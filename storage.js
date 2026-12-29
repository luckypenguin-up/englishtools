const Store = (() => {
  const KEY = 'lingualoop-v1';
  const initial = () => ({ schemaVersion: 3, material: '', words: [], grammar: [], mastered: [], attempts: [], wrong: [], plans: [], tasks: [], taskFileVersions: [], taskHistory: [], pendingTaskReviews: [], files: [], materialSections: [], taskMaterialLinks: [], lastStudy: '', streak: 0 });
  const id = prefix => `${prefix}-${crypto.randomUUID()}`;
  const fingerprint = text => {
    let value = 2166136261;
    for (const char of String(text || '')) { value ^= char.codePointAt(0); value = Math.imul(value, 16777619); }
    return (value >>> 0).toString(16);
  };
  const read = () => {
    try {
      const data = { ...initial(), ...JSON.parse(localStorage.getItem(KEY) || '{}') };
      if (!Array.isArray(data.tasks) || !data.tasks.length) data.tasks = (data.plans || []).map(plan => ({
        ...plan, currentContent: plan.currentContent || plan.task, sourceFileId: plan.sourceFileId || '', active: plan.active !== false,
        type: plan.category || TaskLibrary.taskType(plan.task), progress: { ...(plan.progress || {}), done: Boolean(plan.done) },
        contentVersions: plan.contentVersions || [{ content: plan.task, changedAt: plan.createdAt || Date.now() }]
      }));
      data.schemaVersion = 3;
      return data;
    } catch { return initial(); }
  };
  const write = (data, options = {}) => { localStorage.setItem(KEY, JSON.stringify({ ...data, schemaVersion: 3 })); if (!options.silent) window.dispatchEvent(new CustomEvent('store-change')); };
  const fileId = (kind, name) => `file-${kind}-${fingerprint(`${kind}|${String(name).normalize('NFKC').trim().toLowerCase()}`)}`;
  const saveMaterial = data => { const old = read(); write({ ...old, ...data, mastered: [], attempts: [], wrong: [] }); };
  const studyToday = () => { const d = read(), today = new Date().toDateString(); if (d.lastStudy !== today) { const yesterday = new Date(Date.now() - 864e5).toDateString(); d.streak = d.lastStudy === yesterday ? d.streak + 1 : 1; d.lastStudy = today; write(d); } };
  const markMastered = word => { const d = read(); if (!d.mastered.includes(word)) d.mastered.push(word); write(d); };
  const importWords = (words, source) => { const d = read(), known = new Set(d.words.map(item => item.word.toLowerCase())); const fresh = words.filter(item => !known.has(item.word.toLowerCase())); d.words.push(...fresh); d.vocabularySources = [...new Set([...(d.vocabularySources || []), source])]; write(d); return fresh.length; };
  const record = (question, correct, category) => { const d = read(); d.attempts.push({ id: id('attempt'), questionId: question.id, correct, category, at: Date.now() }); if (!correct && !d.wrong.some(item => item.id === question.id)) d.wrong.unshift({ ...question, nextReview: Date.now() + 3 * 864e5 }); if (correct) d.wrong = d.wrong.filter(item => item.id !== question.id); write(d); studyToday(); };
  const ensurePlan = task => ({ ...task, task: task.currentContent || task.task, done: Boolean(task.progress?.done ?? task.done), category: task.type || task.category || TaskLibrary.taskType(task.currentContent || task.task) });
  const rebuildWorkbookPlans = (data, sourceFileId) => {
    const untouched = (data.plans || []).filter(plan => plan.sourceFileId !== sourceFileId);
    const managed = data.tasks.filter(task => task.sourceFileId === sourceFileId).map(ensurePlan);
    data.plans = [...untouched, ...managed];
  };
  const addPlan = (date, taskText) => {
    const d = read(), now = Date.now();
    d.plans.unshift({ id: id('manual-task'), date, time: '', task: taskText, currentContent: taskText, type: TaskLibrary.taskType(taskText), category: TaskLibrary.taskType(taskText), done: false, active: true, createdAt: now });
    write(d);
  };
  const importPlans = plans => { const d = read(), known = new Set(d.plans.map(item => item.id)); const fresh = plans.filter(item => !known.has(item.id)); d.plans.push(...fresh); write(d); return fresh.length; };
  const saveCategoryMaterial = (category, material) => { const d = read(); d.trainingMaterials = d.trainingMaterials || {}; d.trainingMaterials[category] = [...(d.trainingMaterials[category] || []).filter(item => item.id !== material.id), material]; write(d); };
  const recordFileVersion = (data, fileRecord, version) => {
    const existing = data.files.find(item => item.id === fileRecord.id);
    if (!existing) data.files.push({ ...fileRecord, versions: [version] });
    else {
      existing.name = fileRecord.name; existing.kind = fileRecord.kind;
      existing.versions = [...(existing.versions || []).map(item => ({ ...item, isActive: false, statusChangedAt: Date.now() })), version];
    }
  };
  const saveTaskWorkbook = (file, sourceFileId, path, hash, parsed) => {
    const d = read(), versionId = id('task-version');
    const previousVersions = d.taskFileVersions.filter(item => item.fileId === sourceFileId);
    const versionNumber = previousVersions.length + 1;
    const version = { id: versionId, fileId: sourceFileId, fileName: file.name, storagePath: path, versionNumber, uploadedAt: Date.now(), isActive: true, contentHash: hash, taskCount: parsed.tasks.length, duplicateCount: parsed.duplicates.length };
    d.taskFileVersions = d.taskFileVersions.map(item => item.fileId === sourceFileId ? { ...item, isActive: false, statusChangedAt: Date.now() } : item).concat(version);
    recordFileVersion(d, { id: sourceFileId, kind: 'task-workbook', name: file.name }, { ...version, id: versionId, fileId: sourceFileId });
    const reconciliation = TaskLibrary.reconcile(d.tasks, parsed.tasks, versionId, sourceFileId);
    d.tasks = reconciliation.tasks;
    for (const change of reconciliation.changes.changed) d.taskHistory.push({ id: id('task-history'), taskId: change.id, previousContent: change.previous, newContent: change.current, versionId, changedAt: Date.now() });
    d.pendingTaskReviews = (d.pendingTaskReviews || []).map(review => review.fileId === sourceFileId && review.active !== false ? { ...review, active: false, resolvedAt: Date.now(), updatedAt: Date.now() } : review).concat(reconciliation.changes.review.map(review => ({ ...review, id: id('task-review'), fileId: sourceFileId, versionId, createdAt: Date.now(), active: true })));
    d.lastTaskImport = { versionId, fileId: sourceFileId, changes: reconciliation.changes, duplicates: parsed.duplicates.length };
    rebuildWorkbookPlans(d, sourceFileId);
    write(d);
    return { ...reconciliation.changes, duplicateCount: parsed.duplicates.length, versionId, versionNumber };
  };
  const saveMaterialFile = (file, sourceFileId, path, hash, sections, versionId = id('material-version')) => {
    const d = read(), record = d.files.find(item => item.id === sourceFileId) || { id: sourceFileId, kind: 'material', name: file.name, versions: [], createdAt: Date.now() };
    const previous = [...(record.versions || [])].reverse().find(item => item.kind === 'material-version');
    const changed = !previous || previous.contentHash !== hash;
    const versionNumber = (record.versions || []).length + 1;
    const version = { id: versionId, kind: 'material-version', versionNumber, storagePath: path, contentHash: hash, uploadedAt: Date.now(), sectionCount: sections.length, isActive: true };
    recordFileVersion(d, record, version);
    if (changed) {
      const previousSections = d.materialSections.filter(item => item.sourceFileId === sourceFileId && item.active !== false);
      d.materialSections = d.materialSections.map(item => item.sourceFileId === sourceFileId ? { ...item, active: false, updatedAt: Math.max(Date.now(), Number(item.updatedAt || 0) + 1) } : item);
      const indexed = sections.map(item => ({ ...item, versionId, sourceFileId, sourceFileName: file.name, active: true }));
      d.materialSections.push(...indexed);
      d.taskMaterialLinks = d.taskMaterialLinks.concat(d.taskMaterialLinks.filter(link => link.active !== false && link.sourceFileId === sourceFileId && link.sectionId).flatMap(link => {
        const oldSection = previousSections.find(item => item.id === link.sectionId);
        const replacement = oldSection && indexed.find(item => item.paragraphIndex === oldSection.paragraphIndex);
        return replacement ? [{ ...link, id: id('task-material-link'), sectionId: replacement.id, versionId, createdAt: Date.now(), rebasedFrom: link.id }] : [];
      }));
    }
    write(d);
    return { file: record, version, changed };
  };
  const saveUploadedAsset = (file, fileRecord) => {
    const d = read();
    const sourceFileId = fileRecord.id || fileId('asset', file.name);
    const record = d.files.find(item => item.id === sourceFileId) || { id: sourceFileId, name: file.name, kind: fileRecord.kind || 'asset', versions: [], createdAt: Date.now() };
    const previous = [...record.versions].reverse().find(item => item.kind === 'asset-version');
    const version = { id: id('asset-version'), kind: 'asset-version', storagePath: fileRecord.path, contentHash: fileRecord.contentHash || '', uploadedAt: Date.now(), size: file.size, contentType: file.type || '', isActive: true };
    recordFileVersion(d, record, version);
    d.cloudFiles = [...(d.cloudFiles || []).filter(item => item.id !== fileRecord.id), { ...fileRecord, logicalFileId: sourceFileId, previousVersionId: previous?.id || '' }];
    write(d);
    return { ...fileRecord, logicalFileId: sourceFileId, versionId: version.id };
  };
  const saveTaskMaterialLink = link => {
    const d = read(), existing = d.taskMaterialLinks.find(item => item.taskId === link.taskId && item.sectionId === link.sectionId && item.active !== false);
    if (link.isPrimary) d.taskMaterialLinks = d.taskMaterialLinks.map(item => item.taskId === link.taskId ? { ...item, isPrimary: false, updatedAt: Date.now() } : item);
    const saved = { ...(existing || {}), ...link, id: existing?.id || link.id || id('task-material-link'), updatedAt: Date.now(), active: true };
    d.taskMaterialLinks = [...d.taskMaterialLinks.filter(item => item.id !== saved.id), saved];
    write(d); return saved.id;
  };
  const removeTaskMaterialLink = linkId => { const d = read(); d.taskMaterialLinks = d.taskMaterialLinks.map(link => link.id === linkId ? { ...link, active: false, removedAt: Date.now(), updatedAt: Date.now() } : link); write(d); };
  const saveSpeakingAudio = (topic, kind, dataUrl) => { const d = read(); d.speakingAudio = d.speakingAudio || {}; d.speakingAudio[topic] = { ...(d.speakingAudio[topic] || {}), [kind]: dataUrl }; write(d); };
  const togglePlan = planId => {
    const d = read(), plan = d.plans.find(item => item.id === planId), task = d.tasks.find(item => item.id === planId);
    if (!plan) return;
    plan.done = !plan.done; plan.doneAt = plan.done ? Date.now() : null; plan.updatedAt = Date.now();
    if (task) { task.progress = { ...(task.progress || {}), done: plan.done, doneAt: plan.doneAt, updatedAt: Date.now() }; task.updatedAt = Date.now(); }
    write(d);
  };
  const removePlan = planId => { const d = read(); d.tasks = d.tasks.map(task => task.id === planId ? { ...task, active: false, removedByUser: true, updatedAt: Date.now() } : task); d.plans = d.plans.map(plan => plan.id === planId ? { ...plan, active: false, removedByUser: true, updatedAt: Date.now() } : plan); write(d); };
  const resolveTaskReview = (reviewId, existingId = '') => {
    const d = read(), review = d.pendingTaskReviews.find(item => item.id === reviewId);
    if (!review) return false;
    if (existingId) {
      const prior = d.tasks.find(item => item.id === existingId), provisional = d.tasks.find(item => item.id === review.provisionalTaskId);
      if (prior && provisional) {
        const previous = prior.currentContent;
        Object.assign(prior, { currentContent: review.incoming.task, date: review.incoming.date, time: review.incoming.time, type: review.incoming.type, sourceFileId: review.fileId, active: true, updatedAt: Date.now(), contentVersions: [...(prior.contentVersions || []), { versionId: review.versionId, content: review.incoming.task, changedAt: Date.now() }] });
        prior.progress = { ...(prior.progress || {}), ...(provisional.progress || {}) };
        prior.notes = [...new Set([...(prior.notes || []), ...(provisional.notes || [])])];
        prior.userSentences = [...new Set([...(prior.userSentences || []), ...(provisional.userSentences || [])])];
        d.taskHistory.push({ id: id('task-history'), taskId: prior.id, previousContent: previous, newContent: review.incoming.task, versionId: review.versionId, changedAt: Date.now(), reviewedMatch: true });
        d.tasks = d.tasks.filter(item => item.id !== provisional.id);
      }
    }
    d.pendingTaskReviews = d.pendingTaskReviews.map(item => item.id === reviewId ? { ...item, active: false, resolvedAt: Date.now(), updatedAt: Date.now() } : item);
    rebuildWorkbookPlans(d, review.fileId); write(d); return true;
  };
  const savePlanNotes = (planId, notes, userSentences) => { const d = read(); d.tasks = d.tasks.map(task => task.id === planId ? { ...task, notes, userSentences, updatedAt: Date.now() } : task); write(d); };
  return { read, write, fileId, saveMaterial, studyToday, markMastered, importWords, record, addPlan, importPlans, saveCategoryMaterial, saveSpeakingAudio, saveTaskWorkbook, saveMaterialFile, saveUploadedAsset, saveTaskMaterialLink, removeTaskMaterialLink, togglePlan, removePlan, resolveTaskReview, savePlanNotes, clear: () => localStorage.removeItem(KEY) };
})();
