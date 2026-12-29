const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto').webcrypto;
const storageCalls = [];
let storageFailure = null;
let databaseFailure = null;
let userDataRow = null;
let authUser = { id: 'test-user-uid', email: 'test@example.invalid' };
const cloudClient = {
  auth: {
    getSession: async () => ({ data: { session: authUser ? { user: { id: 'cached-session-user' } } : null }, error: null }),
    getUser: async () => ({ data: { user: authUser }, error: null })
  },
  storage: { from: bucket => ({ upload: async (path, file, options) => { storageCalls.push({ bucket, path, fileName: file.name, options }); return storageFailure ? { error: storageFailure } : { data: { path }, error: null }; } }) },
  from: () => ({ select() { return this; }, eq() { return this; }, maybeSingle: async () => ({ data: userDataRow, error: null }), upsert: async row => { if (databaseFailure) return { error: databaseFailure }; userDataRow = row; return { error: null }; } })
};

const context = vm.createContext({
  crypto,
  console,
  Date,
  Math,
  Set,
  Map,
  String,
  Number,
  Boolean,
  Object,
  Array,
  JSON,
  RegExp,
  Error,
  Uint8Array,
  localStorage: (() => {
    const values = new Map();
    return { getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
  })(),
  CustomEvent: class CustomEvent { constructor(type) { this.type = type; } },
  window: { dispatchEvent() {}, XLSX: { utils: { sheet_to_json: sheet => sheet.rows } }, supabase: { createClient: () => cloudClient } },
  XLSX: { utils: { sheet_to_json: sheet => sheet.rows } }
});
for (const file of ['task-library.js', 'corpus.js', 'storage.js', 'cloud.js']) vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
const { TaskLibrary, Corpus, Store, Cloud } = vm.runInContext('({ TaskLibrary, Corpus, Store, Cloud })', context);

const workbook = rows => ({ SheetNames: ['Plan'], Sheets: { Plan: { rows } } });
const fakeFile = name => ({ name, size: 128, type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
const saveWord = (name, text) => {
  const file = fakeFile(name), sourceId = Store.fileId('material', name), versionId = `version-${crypto.randomUUID()}`;
  const sections = Corpus.parseText(text, sourceId, versionId, name);
  return Store.saveMaterialFile(file, sourceId, `user/${versionId}.docx`, `hash-${text}`, sections, versionId);
};

test('Excel 更新新增日期时不重复历史任务，并把多个 Word 来源组装到同一主题', () => {
  const fileId = Store.fileId('spreadsheet', 'daily-plan.xlsx');
  const first = TaskLibrary.parseWorkbook(workbook([
    ['', '12.18', '12.19'],
    ['9:30', '自学 Vegetables（新题）中的语料，积累表达并录音', '练习阅读资料'],
    ['10:30', '选择2道题库中的题目回答，发语音打卡', '复习单词 List 1'],
    ['11:30', '单词，打卡', '练习写作']
  ]), 2026);
  assert.equal(first.tasks.length, 6);
  const one = Store.saveTaskWorkbook(fakeFile('daily-plan.xlsx'), fileId, 'user/a.xlsx', 'hash-a', first);
  assert.equal(one.added.length, 6);
  const firstState = Store.read(), oral = firstState.tasks.find(task => task.date === '2026-12-18' && task.currentContent.includes('Vegetables'));
  oral.progress = { done: true, doneAt: Date.now(), updatedAt: Date.now() };
  oral.recordings = [{ id: 'recording-a', path: 'user/audio-a.wav' }];
  Store.write(firstState);

  saveWord('part1-corpus.docx', '# Vegetables（新题）\nVegetables can provide rich vitamins and help us keep a balanced diet.');
  saveWord('selected-expressions.docx', '# Vegetables\n## 精选表达\nA balanced diet: I eat vegetables every day to keep a balanced diet.');
  const second = TaskLibrary.parseWorkbook(workbook([
    ['', '12.18', '12.19', '12.20', '12.21'],
    ['9:30', '自学 Vegetables（新题）中的语料，积累表达并录音', '练习阅读资料', '写作练习', '听力练习'],
    ['10:30', '选择2道题库中的题目回答，发语音打卡', '复习单词 List 1', '新单词学习', '听写复盘'],
    ['11:30', '单词，打卡', '练习写作', '', '']
  ]), 2026);
  const two = Store.saveTaskWorkbook(fakeFile('daily-plan.xlsx'), fileId, 'user/b.xlsx', 'hash-b', second);
  assert.equal(two.added.length, 4);
  assert.equal(Store.read().tasks.filter(task => task.sourceFileId === fileId && task.active !== false).length, 10);
  assert.equal(Store.read().taskFileVersions.filter(item => item.fileId === fileId).length, 2);
  saveWord('model-answers.docx', '# Vegetables\n## 示范答案\nYes, I try to have vegetables with every meal because they are high in vitamins.');
  const matches = Corpus.matchTask(oral, Store.read().materialSections, Store.read().taskMaterialLinks);
  assert.deepEqual(new Set(matches.map(item => item.section.sourceFileName)), new Set(['part1-corpus.docx', 'selected-expressions.docx', 'model-answers.docx']));
  assert.equal(Store.read().tasks.find(task => task.id === oral.id).progress.done, true);
  assert.equal(Store.read().tasks.find(task => task.id === oral.id).recordings.length, 1);
});

test('修改已完成任务时保留任务身份、旧内容版本、完成状态和录音', () => {
  const data = Store.read(), fileId = Store.fileId('spreadsheet', 'daily-plan.xlsx');
  const existing = data.tasks.find(task => task.date === '2026-12-18' && task.currentContent.includes('Vegetables'));
  const changedWorkbook = TaskLibrary.parseWorkbook(workbook([
    ['', '12.18'], ['9:30', '自学 Vegetables（新题）语料，整理三条例句并录音打卡']
  ]), 2026);
  const result = Store.saveTaskWorkbook(fakeFile('daily-plan.xlsx'), fileId, 'user/c.xlsx', 'hash-c', changedWorkbook);
  const updated = Store.read().tasks.find(task => task.id === existing.id);
  assert.equal(result.changed.length, 1);
  assert.equal(updated.currentContent, changedWorkbook.tasks[0].task);
  assert.equal(updated.contentVersions.length, 2);
  assert.equal(updated.progress.done, true);
  assert.equal(updated.recordings.length, 1);
  assert.equal(Store.read().taskHistory.some(item => item.taskId === existing.id), true);
});

test('识别重复 Excel 行，并把无法明确匹配的旧任务放入人工确认', () => {
  const parsed = TaskLibrary.parseWorkbook(workbook([
    ['', '12.18'], ['9:30', '完全不同的新任务'], ['9:30', '完全不同的新任务']
  ]), 2026);
  assert.equal(parsed.tasks.length, 1);
  assert.equal(parsed.duplicates.length, 1);
  const existing = [{ id: 'previous-task-id', sourceFileId: 'source', date: '2026-12-18', time: '9:30', currentContent: '完成旧的阅读理解练习', active: true, progress: { done: true } }];
  const result = TaskLibrary.reconcile(existing, parsed.tasks, 'version', 'source');
  assert.equal(result.changes.review.length, 1);
  assert.equal(result.changes.review[0].candidateIds[0].id, 'previous-task-id');
});

test('Storage 上传使用有效登录 UID、安全文件名和 learning-files，并保留原始错误', async () => {
  storageFailure = null;
  const uploaded = await Cloud.uploadFile({ name: '../课程/学习计划.docx', type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: 128 });
  assert.equal(Cloud.diagnostics().project, 'nmshvtctnwhqdwcofscm.supabase.co');
  assert.equal(Cloud.diagnostics().bucket, 'learning-files');
  assert.equal(storageCalls.at(-1).bucket, 'learning-files');
  assert.match(uploaded.path, /^test-user-uid\/_课程_学习计划-[0-9a-f-]{36}\.docx$/);
  assert.equal(uploaded.path.split('/').length, 2);
  assert.equal(uploaded.path.includes('..'), false);
  assert.equal(storageCalls.at(-1).options.upsert, false);
  assert.equal(storageCalls.at(-1).options.cacheControl, '3600');
  const sourceId = Store.fileId('material', 'small-sample.docx'), versionId = 'small-sample-version';
  Store.saveMaterialFile(fakeFile('small-sample.docx'), sourceId, uploaded.path, 'small-docx-hash', Corpus.parseText('# Sample\nThis is a tiny sample document.', sourceId, versionId, 'small-sample.docx'), versionId);
  assert.equal(await Cloud.push(), true);
  assert.equal(userDataRow.user_id, 'test-user-uid');
  assert.equal(userDataRow.data.files.find(file => file.id === sourceId).versions[0].storagePath, uploaded.path);

  const storageCallCount = storageCalls.length;
  authUser = null;
  await assert.rejects(Cloud.uploadFile(fakeFile('no-session.docx')), /请先登录后上传云端文件/);
  assert.equal(storageCalls.length, storageCallCount);
  authUser = { id: 'test-user-uid', email: 'test@example.invalid' };

  storageFailure = Object.assign(new Error('new row violates row-level security policy'), { name: 'StorageApiError', statusCode: '403', error: 'Unauthorized' });
  await assert.rejects(Cloud.uploadFile({ name: 'small-sample.docx', type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: 128 }), error => {
    const diagnostic = JSON.parse(Cloud.describeError(error));
    assert.equal(diagnostic.statusCode, '403');
    assert.equal(diagnostic.errorCode, 'Unauthorized');
    assert.match(diagnostic.message, /row-level security policy/);
    assert.equal(diagnostic.bucket, 'learning-files');
    assert.match(diagnostic.path, /^test-user-uid\//);
    return true;
  });
  storageFailure = null;

  storageFailure = Object.assign(new Error('Bucket not found'), { name: 'StorageApiError', statusCode: '404', error: 'NoSuchBucket' });
  await assert.rejects(Cloud.uploadFile(fakeFile('small-sample.docx')), error => {
    const diagnostic = JSON.parse(Cloud.describeError(error));
    assert.equal(diagnostic.statusCode, '404');
    assert.equal(diagnostic.errorCode, 'NoSuchBucket');
    assert.match(diagnostic.message, /Bucket not found/);
    assert.match(diagnostic.path, /^test-user-uid\//);
    return true;
  });
  storageFailure = null;

  databaseFailure = Object.assign(new Error('user_data write rejected'), { code: '42501', status: 403 });
  await assert.rejects(Cloud.push(), error => {
    const diagnostic = JSON.parse(Cloud.describeError(error));
    assert.equal(diagnostic.step, 'upsert public.user_data');
    assert.equal(diagnostic.userId, 'test-user-uid');
    assert.equal(diagnostic.statusCode, 403);
    assert.equal(diagnostic.errorCode, '42501');
    assert.match(diagnostic.message, /user_data write rejected/);
    return true;
  });
  databaseFailure = null;
});

test('追加 Word 语料只新增版本和索引，不移除其他文件内容', () => {
  const before = Store.read().materialSections.filter(section => section.active !== false).length;
  const saved = saveWord('vegetables-supplement.docx', '# Vegetables\nFresh produce is easy to add to everyday meals.');
  const sections = Store.read().materialSections.filter(section => section.active !== false);
  assert.equal(saved.changed, true);
  assert.ok(sections.length > before);
  assert.ok(Store.read().files.some(file => file.id === Store.fileId('material', 'vegetables-supplement.docx')));
  const task = Store.read().plans.find(item => item.currentContent?.includes('Vegetables')) || Store.read().plans.find(item => item.task.includes('Vegetables'));
  assert.ok(Corpus.matchTask(task, sections, Store.read().taskMaterialLinks).some(match => match.section.sourceFileName === 'vegetables-supplement.docx'));
});

test('Word 更新后，另一端的旧快照不会把旧语料重新标成当前内容', () => {
  const stale = Store.read(), sourceId = Store.fileId('material', 'part1-corpus.docx');
  const oldSectionIds = stale.materialSections.filter(section => section.sourceFileId === sourceId && section.active !== false).map(section => section.id);
  saveWord('part1-corpus.docx', '# Vegetables（新题）\nUpdated corpus content adds new examples for this topic.');
  Cloud.merge(stale);
  const current = Store.read().materialSections;
  assert.ok(oldSectionIds.every(id => current.find(section => section.id === id)?.active === false));
  assert.ok(current.some(section => section.sourceFileId === sourceId && section.active === true && section.originalContent.includes('Updated corpus content')));
});

test('两端合并会保留任务进度、录音、资料版本和另一台设备新增的任务', () => {
  const local = Store.read(), task = local.tasks.find(item => item.currentContent.includes('Vegetables'));
  const remoteTask = { ...task, progress: { done: true, doneAt: Date.now() + 10000, updatedAt: Date.now() + 10000 }, recordings: [{ id: 'recording-b', path: 'user/audio-b.wav' }] };
  const remote = { ...local, tasks: [remoteTask, { id: 'remote-new-task', date: '2026-12-22', task: 'new task from phone', currentContent: 'new task from phone', active: true, progress: { done: false } }], files: [...local.files, { id: 'phone-file', name: 'phone.docx', kind: 'material', versions: [{ id: 'phone-version', versionNumber: 1, uploadedAt: Date.now(), storagePath: 'user/phone.docx', isActive: true }] }] };
  assert.equal(Cloud.merge(remote), true);
  const merged = Store.read(), mergedTask = merged.tasks.find(item => item.id === task.id);
  assert.equal(merged.tasks.some(item => item.id === 'remote-new-task'), true);
  assert.equal(mergedTask.progress.done, true);
  assert.equal(mergedTask.recordings.length, 2);
  assert.equal(merged.files.some(file => file.id === 'phone-file'), true);
});
