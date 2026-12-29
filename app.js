(() => {
  let session = { mode: '', current: null, count: 0, max: 8, revealed: false, answered: false };
  let planCategoryFilter = '';
  const $ = s => document.querySelector(s); const $$ = s => [...document.querySelectorAll(s)];
  const labels = { flash: '单词闪卡', spelling: '拼写填空', meaning: '词义配对', grammar: '语法训练' };
  function toast(msg) { const el = $('#toast'); el.textContent = msg; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 2200); }
  async function renderAccount() { const s = await Cloud.session(); const b = $('#account-btn'); const panel = $('#account-panel'); if (!b) return; b.textContent = s ? `已同步 · ${s.user.email?.split('@')[0] || '账号'}` : '登录同步'; b.classList.toggle('connected', !!s); $('#account-login-form').classList.toggle('hidden', !!s); $('#account-logout').classList.toggle('hidden', !s); $('#account-status').textContent = s ? `当前账号：${s.user.email || ''}，资料和学习进度会同步到其他设备。` : '使用同一邮箱和密码登录，即可同步不同设备的数据。'; if (s) panel.classList.remove('hidden'); }
  async function openAccount() { $('#account-panel').classList.toggle('hidden'); await renderAccount(); }
  function nav(view) { $$('.view').forEach(x => x.classList.toggle('active', x.id === `view-${view}`)); $$('.nav-link').forEach(x => x.classList.toggle('active', x.dataset.nav === view)); if (view === 'home' || view === 'progress') renderStats(); if (view === 'plan') { renderPlan(); renderLinkedMaterials(); } }
  function accuracy(list, category) { const a = list.filter(x => !category || x.category === category); return a.length ? `${Math.round(a.filter(x => x.correct).length / a.length * 100)}%` : '—'; }
  const dayKey = date => { const tz = new Date(date.getTime() - date.getTimezoneOffset() * 60000); return tz.toISOString().slice(0, 10); };
  const esc = value => String(value).replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[c]);
  const classifyPlanTask = task => { const t = task.toLowerCase(); if (/听力|听写|精听|音频|听力复盘|listening|剑桥/.test(t)) return 'listening'; if (/阅读|passage|headings|reading/.test(t)) return 'reading'; if (/写作|作文|小作文|大作文|task\s*[12]|writing/.test(t)) return 'writing'; if (/口语|part\s*[123]|跟读|录音|发语音|语音打卡|语料|speaking|题库.*(回答|示范)|题库.*语音/.test(t)) return 'speaking'; if (/单词|词汇|词表|背词|list\s*\d|拼写|vocabulary/.test(t)) return 'vocabulary'; if (/复盘|总结|反思|错题|review/.test(t)) return 'review'; return 'general'; };
  function renderPlan() { const date = $('#plan-date').value || dayKey(new Date()); $('#plan-date').value = date; let plans = Store.read().plans.filter(x => x.date === date && x.active !== false); plans.forEach(x => { if (!x.category) x.category = classifyPlanTask(x.task); }); if (planCategoryFilter) plans = plans.filter(x => x.category === planCategoryFilter); plans.sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99')); const done = plans.filter(x => x.done).length; const categoryName = { listening: '听力训练', reading: '阅读训练', writing: '写作训练', speaking: '口语训练', vocabulary: '词汇听写', review: '复盘总结' }[planCategoryFilter]; const audio = () => ''; $('#plan-summary').textContent = plans.length ? `${new Date(`${date}T12:00:00`).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })}${categoryName ? ` · ${categoryName}` : ''}：已完成 ${done} / ${plans.length} 项` : '当天没有匹配的学习任务。'; $('#plan-list').innerHTML = plans.length ? plans.map(p => `<article class="plan-item ${p.done ? 'done' : ''}"><input type="checkbox" data-plan-toggle="${p.id}" ${p.done ? 'checked' : ''} aria-label="标记任务完成"><div class="plan-item-content">${p.time ? `<p class="plan-item-time">${esc(p.time)}</p>` : ''}<p class="plan-item-task">${esc(p.currentContent || p.task)}</p>${audio(p)}</div><button class="remove-plan" data-plan-remove="${p.id}" aria-label="移入历史任务">×</button></article>`).join('') : '<p class="muted text-center py-5">没有匹配任务，可以切换日期或训练类型。</p>'; $$('[data-plan-toggle]').forEach(x => x.onchange = () => { Store.togglePlan(x.dataset.planToggle); renderPlan(); renderStats(); }); $$('[data-plan-remove]').forEach(x => x.onclick = () => { Store.removePlan(x.dataset.planRemove); toast('任务已移入历史记录'); renderPlan(); renderStats(); }); }
  function renderStats() { const d = Store.read(); const due = d.wrong.filter(x => !x.nextReview || x.nextReview <= Date.now()).length; const todayPlans = d.plans.filter(x => x.date === dayKey(new Date()) && x.active !== false); const todayDone = todayPlans.filter(x => x.done).length; $('#streak-count').textContent = d.streak; $('#stat-words').textContent = d.words.length; $('#stat-mastered').textContent = d.mastered.length; $('#stat-accuracy').textContent = accuracy(d.attempts); $('#hero-title').textContent = d.words.length ? '继续你的专属训练' : '导入你的第一份资料'; $('#hero-copy').textContent = d.words.length ? `已从你的资料中整理出 ${d.words.length} 个词汇与 ${d.grammar.length} 个语法句式。登录后可在其他设备继续学习。` : 'Excel 安排每日任务，Word 提供语料；登录后资料会同步到其他设备。'; $('#review-note').textContent = due ? `${due} 道错题该复习了` : d.wrong.length ? `${d.wrong.length} 道待复习` : ''; $('#today-plan-count').textContent = todayPlans.length ? `今日完成 ${todayDone} / ${todayPlans.length} 项` : '还没有安排任务'; $('#today-plan-detail').textContent = todayPlans.length ? (todayDone === todayPlans.length ? '今天的计划已全部完成！' : '打开计划页继续完成任务') : '前往计划页添加学习任务'; $('#mastery-text').textContent = `${d.mastered.length} / ${d.words.length}`; $('#mastery-bar').style.width = d.words.length ? `${d.mastered.length / d.words.length * 100}%` : '0%'; $('#grammar-rate').textContent = accuracy(d.attempts, 'grammar'); $('#wrong-count').textContent = d.wrong.length; $('#wrong-list').innerHTML = d.wrong.length ? d.wrong.slice(0, 8).map(q => `<div class="wrong-item"><b>${q.word || q.answer || '语法题'}</b><small>${q.original || q.sentence || '来自你的导入资料'}</small></div>`).join('') : '<p class="muted">还没有错题，继续保持！</p>'; }
  function ensureMaterial(mode) { const d = Store.read(); const viable = mode === 'grammar' ? d.grammar.length : mode === 'meaning' ? d.words.filter(x => x.definition).length >= 4 : mode === 'spelling' ? d.words.some(x => x.sentence) : d.words.length; if (!viable) { toast(mode === 'meaning' ? '词义配对需要至少 4 个带中文释义的单词' : '资料不足，请先导入包含英语句子的内容'); nav('import'); return false; } return true; }
  function start(mode) { if (!ensureMaterial(mode)) return; session = { mode, current: null, count: 0, max: 8, revealed: false, answered: false }; nav('practice'); next(); }
  function next() { const d = Store.read(); const fn = Generator[session.mode]; session.current = fn(session.mode === 'grammar' ? d.grammar : d.words); if (!session.current) { toast('暂时无法从这份资料生成此题型'); nav('import'); return; } session.count++; session.revealed = false; session.answered = false; $('#practice-type').textContent = labels[session.mode]; $('#practice-progress').style.width = `${Math.min(session.count / session.max, 1) * 100}%`; renderQuestion(); }
  function renderQuestion() { const q = session.current, c = $('#practice-card'), actions = $('#practice-actions'); actions.innerHTML = ''; if (q.type === 'flash') { c.innerHTML = `<p class="question-label">点击卡片翻看释义</p><div class="word-large">${q.word}</div>${session.revealed ? `<p class="sentence">${q.definition}</p>${q.sentence ? `<p class="sentence mt-4 text-slate-500">“${q.sentence}”</p>` : ''}` : '<p class="flip-hint">轻触卡片，查看释义与原句</p>'}`; c.onclick = () => { session.revealed = true; renderQuestion(); }; actions.innerHTML = `<div class="action-row"><button class="light" id="review-word">待复习</button><button id="master-word">已掌握 ✓</button></div>`; $('#review-word').onclick = () => { Store.record(q, false, 'word'); toast('已加入复习队列'); next(); }; $('#master-word').onclick = () => { Store.markMastered(q.word); Store.record(q, true, 'word'); toast('标记为已掌握'); next(); }; return; }
    if (q.type === 'meaning') { c.innerHTML = `<p class="question-label">选择对应释义</p><div class="word-large">${q.word}</div><div class="mt-5">${q.options.map((o,i) => `<button class="option" data-option="${i}">${o}</button>`).join('')}</div><div id="answer-feedback"></div>`; $$('[data-option]').forEach(b => b.onclick = () => answer(b.textContent, b)); return; }
    const label = q.kind === 'clause' ? '补全资料原句中的引导词' : q.kind === 'error' ? '补全资料原句中的语法形式' : '在原句中补全单词'; c.innerHTML = `<p class="question-label">${label}</p><p class="sentence mt-7">${q.sentence}</p><input id="answer-input" class="answer-input" placeholder="输入答案" autocomplete="off" /><div id="answer-feedback"></div>`; actions.innerHTML = '<button id="check-answer" class="w-full bg-cyan-700 text-white min-h-[52px] rounded-[14px] font-bold">检查答案</button>'; $('#check-answer').onclick = () => answer($('#answer-input').value); $('#answer-input').onkeydown = e => { if (e.key === 'Enter') answer(e.target.value); }; }
  function answer(value, button) { if (session.answered) return; const q = session.current, ok = value.trim().toLowerCase() === q.answer.trim().toLowerCase(); session.answered = true; Store.record(q, ok, q.type === 'grammar' ? 'grammar' : 'word'); if (button) { button.classList.add(ok ? 'correct' : 'wrong'); if (!ok) $$('[data-option]').find(x => x.textContent === q.answer)?.classList.add('correct'); } else { $('#answer-input').classList.add(ok ? 'border-emerald-400' : 'border-rose-400'); $('#answer-input').disabled = true; $('#check-answer')?.remove(); } $('#answer-feedback').innerHTML = `<p class="result ${ok ? 'good' : 'bad'}">${ok ? '回答正确！' : `正确答案：${q.answer}`} ${q.original ? `<br><span class="font-normal text-slate-500">${q.original}</span>` : ''}</p><button id="next-question" class="w-full bg-cyan-700 text-white min-h-[52px] rounded-[14px] font-bold mt-2">${session.count >= session.max ? '完成本轮练习' : '下一题 →'}</button>`; $('#next-question').onclick = () => session.count >= session.max ? (toast('本轮训练已完成！'), nav('home')) : next(); }
  const sample = `achieve: 实现，达到\nchallenge: 挑战\nconfident: 自信的\nimprove: 改善，提高\nThe student who studies every day will achieve better results.\nAlthough the challenge was difficult, she remained confident.\nI have been learning English since I entered school.\nIf you practise regularly, you can improve your writing.`;
  const normalizePlanDate = value => { const raw = String(value).trim(); const match = raw.match(/^(?:(\d{4})[-/.])?(\d{1,2})\s*[./-]\s*(\d{1,2})(?:日|号)?(?:\s*周[一二三四五六日天])?$|^(\d{1,2})月(\d{1,2})日?$/); if (!match) return ''; const month = Number(match[2] || match[4]); const day = Number(match[3] || match[5]); if (month < 1 || month > 12 || day < 1 || day > 31) return ''; const year = match[1] || new Date().getFullYear(); return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`; };
  const scheduleFromWorkbook = (workbook, fileName) => { const plans = []; workbook.SheetNames.forEach(sheetName => { const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, raw: false, defval: '' }); let dateColumns = []; rows.forEach((row, rowIndex) => { const detected = row.map((cell, index) => ({ date: normalizePlanDate(cell), index })).filter(x => x.date); if (detected.length >= 1) { dateColumns = detected; return; } if (!dateColumns.length) return; const time = String(row[0] || '').trim(); dateColumns.forEach(({ date, index }) => { const task = String(row[index] || '').trim(); if (task && !/^时间$|^日期$/i.test(task)) plans.push({ id: `sheet-${fileName}-${date}-${time}-${index}-${task}`.slice(0, 180), date, time, task, done: false }); }); }); }); return plans; };
  async function extractFile(file) { const ext = file.name.toLowerCase().split('.').pop(); if (ext === 'txt' || ext === 'md') return { text: await file.text(), plans: [] }; const buffer = await file.arrayBuffer(); if ((ext === 'xlsx' || ext === 'xls') && window.XLSX) { const workbook = XLSX.read(buffer, { type: 'array' }); const text = workbook.SheetNames.map(name => { const rows = XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, raw: false, defval: '' }); return `【${name}】\n${rows.map(row => row.join(' | ')).join('\n')}`; }).join('\n\n'); return { text, plans: scheduleFromWorkbook(workbook, file.name) }; } if (ext === 'docx' && window.mammoth) return { text: (await mammoth.extractRawText({ arrayBuffer: buffer })).value, plans: [] }; throw new Error('浏览器暂未加载对应文件解析器，请刷新页面后重试'); }
  const categoryFromFileName = name => { const n = name.toLowerCase(); if (/part\s*[123]|口语|语料|speaking/.test(n)) return 'speaking'; if (/听力|听写|listening|dictation/.test(n)) return 'listening'; if (/阅读|reading|passage/.test(n)) return 'reading'; if (/写作|作文|writing|task\s*[12]/.test(n)) return 'writing'; if (/单词|词汇|word|vocabulary|list\s*\d/.test(n)) return 'vocabulary'; if (/复盘|总结|review/.test(n)) return 'review'; return ''; };
  $('#file-input').onchange = async event => { const file = event.target.files?.[0]; if (!file) return; const status = $('#file-status'); status.textContent = `正在读取 ${file.name}…`; try { const result = await extractFile(file); $('#source-input').value = result.text.trim(); const importedPlans = result.plans?.length ? Store.importPlans(result.plans) : 0; const category = categoryFromFileName(file.name); if (category && result.text.trim()) { const parsed = Parser.parse(result.text); Store.saveCategoryMaterial(category, { name: file.name, text: result.text, sections: extractSections(result.text), words: parsed.words.length, savedAt: Date.now() }); if (category === 'vocabulary' && parsed.words.length) Store.importWords(parsed.words, `${categoryNames?.[category] || category}：${file.name}`); } status.textContent = importedPlans ? `已读取 ${file.name}，按日期导入 ${importedPlans} 项学习任务。` : category ? `已读取 ${file.name}，已归入${({ speaking: '口语', listening: '听力', reading: '阅读', writing: '写作', vocabulary: '词汇', review: '复盘' })[category]}训练。` : `已读取 ${file.name}，请点击“解析并保存”。`; toast(importedPlans ? `已导入 ${importedPlans} 项按日任务` : category ? `已归类到${({ speaking: '口语', listening: '听力', reading: '阅读', writing: '写作', vocabulary: '词汇', review: '复盘' })[category]}训练` : '文件读取成功'); renderPlan(); renderStats(); renderLinkedMaterials(); } catch (error) { status.textContent = '文件读取失败，请检查格式后重试。'; toast(error.message); } };
  $('#sample-btn').onclick = () => { $('#source-input').value = sample; toast('已填入示例资料'); };
  $('#account-btn').onclick = openAccount; $('#account-close').onclick = () => $('#account-panel').classList.add('hidden'); const passwordAction = async type => { const email = $('#account-email').value.trim(); const password = $('#account-password').value; if (!email || !password) return toast('请输入邮箱和密码'); if (password.length < 6) return toast('密码至少需要 6 位'); const button = type === 'login' ? $('#account-login') : $('#account-signup'); button.disabled = true; button.textContent = '处理中…'; try { const result = type === 'login' ? await Cloud.passwordLogin(email, password) : await Cloud.passwordSignup(email, password); if (result.error) return toast(`操作失败：${result.error.message}`); if (type === 'signup' && !result.data.session) { $('#account-status').textContent = '注册成功。请使用相同邮箱和密码登录。'; return; } toast('登录成功，正在同步'); } catch (error) { toast(`登录请求失败：${error.message}`); } finally { button.disabled = false; button.textContent = type === 'login' ? '登录' : '注册'; } }; $('#account-login').onclick = () => passwordAction('login'); $('#account-signup').onclick = () => passwordAction('signup'); $('#account-logout').onclick = async () => { const result = await Cloud.signOut(); if (result?.error) return toast(`退出失败：${result.error.message}`); $('#account-panel').classList.add('hidden'); toast('已退出云端账号'); renderAccount(); }; Cloud.onAuth(async session => { await renderAccount(); if (session) { try { const hadRemote = await Cloud.sync(); renderStats(); renderPlan(); toast(hadRemote ? '云端数据已同步' : '已建立云端数据'); } catch (error) { toast(`云端同步失败：${importErrorMessage(error, 'sync user_data')}`); } } }); window.addEventListener('store-change', () => Cloud.push().catch(error => { const diagnostic = Cloud.describeError(error); console.error('Cloud sync failed', { diagnostic }); $('#file-status')?.replaceChildren(document.createTextNode(`云端同步失败：${importErrorMessage(error, 'sync user_data')}。Supabase 原始诊断：${diagnostic}`)); }));
  $('#import-btn').onclick = () => { const text = $('#source-input').value.trim(); if (!text) return toast('请先粘贴学习资料'); const parsed = Parser.parse(text); if (!parsed.words.length) return toast('没有识别到可用英文内容'); Store.saveMaterial({ material: text, words: parsed.words, grammar: parsed.grammar }); $('#import-result').textContent = `解析完成：已提取 ${parsed.words.length} 个词汇、${parsed.grammar.length} 个语法句式。现在可以开始训练。`; $('#import-result').classList.remove('hidden'); toast('资料已安全保存到本机'); renderStats(); };
  $$('[data-nav]').forEach(b => b.onclick = () => nav(b.dataset.nav)); $$('[data-start]').forEach(b => b.onclick = () => start(b.dataset.start)); $$('[data-plan-category]').forEach(b => b.onclick = () => { planCategoryFilter = b.dataset.planCategory; nav('plan'); }); $('#review-btn').onclick = () => { const w = Store.read().wrong[0]; if (!w) return toast('目前没有待复习错题'); start(w.type === 'grammar' ? 'grammar' : w.type === 'meaning' ? 'meaning' : w.type === 'spelling' ? 'spelling' : 'flash'); }; $('#clear-data-btn').onclick = () => { if (confirm('确定清除本机浏览器保存的数据吗？已同步到云端的数据不会被删除。')) { Store.clear(); toast('本机数据已清除'); nav('home'); } };
  $('#plan-date').onchange = renderPlan; $('#plan-prev').onclick = () => { const d = new Date(`${$('#plan-date').value}T12:00:00`); d.setDate(d.getDate() - 1); $('#plan-date').value = dayKey(d); renderPlan(); }; $('#plan-next').onclick = () => { const d = new Date(`${$('#plan-date').value}T12:00:00`); d.setDate(d.getDate() + 1); $('#plan-date').value = dayKey(d); renderPlan(); }; $('#plan-form').onsubmit = e => { e.preventDefault(); const task = $('#plan-task').value.trim(); if (!task) return; Store.addPlan($('#plan-date').value, task); $('#plan-task').value = ''; toast('任务已保存'); renderPlan(); renderStats(); };
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
  const todayVocabulary = ScheduledVocabulary[dayKey(new Date())]; if (todayVocabulary?.words) { const added = Store.importWords(todayVocabulary.words, `List ${todayVocabulary.list}（${todayVocabulary.learnAudio} / ${todayVocabulary.dictationAudio}）`); if (added) setTimeout(() => toast(`已导入今日 List ${todayVocabulary.list}：${added} 个单词`), 350); } $('#plan-date').value = dayKey(new Date()); const d = Store.read(); $('#source-input').value = d.material; renderStats();
  const categoryNames = { listening: '听力训练', reading: '阅读训练', writing: '写作训练', speaking: '口语训练', vocabulary: '词汇听写', review: '复盘总结' };
  const normalizeTopic = value => String(value || '').toLowerCase().replace(/新题|题库|语料/g, '').replace(/[^a-z0-9]+/g, '');
  const extractSections = text => { const lines = text.split(/\r?\n/).map(x => x.trim()).filter(Boolean); const sections = []; let current = null; lines.forEach(line => { const matches = [...line.matchAll(/[（(]([^（）()]{2,})[）)]/g)]; const candidate = matches.map(m => m[1]).find(x => /[a-z]{3,}/i.test(x)); const titleMatch = candidate?.match(/[A-Za-z][A-Za-z0-9 &'’_-]{2,}/); const title = titleMatch?.[0]?.trim(); if (title) { const same = sections.find(s => normalizeTopic(s.title) === normalizeTopic(title)); if (same) { current = same; current.text += `\n${line}`; } else { current = { title, text: line }; sections.push(current); } } else if (current) current.text += `\n${line}`; }); return sections; };
  function renderLinkedMaterials() { if (planCategoryFilter === 'speaking') return; const materials = Object.values(Store.read().trainingMaterials || {}).flat(); if (!materials.length) return; $$('.plan-item').forEach(item => { const task = item.querySelector('.plan-item-task')?.textContent || ''; const taskTopic = normalizeTopic(task); const material = materials.find(m => (m.sections || extractSections(m.text || '')).some(section => taskTopic.includes(normalizeTopic(section.title)))); if (!material) return; const sections = material.sections || extractSections(material.text || ''); const section = sections.find(s => taskTopic.includes(normalizeTopic(s.title))); if (!section || item.querySelector('.linked-material')) return; const box = document.createElement('details'); box.className = 'linked-material'; box.open = true; box.innerHTML = `<summary>对应语料：${esc(section.title)}</summary><div>${esc(section.text)}</div>`; item.querySelector('.plan-item-content')?.appendChild(box); }); }
  function renderCategoryMaterial() { const panel = $('#category-material-panel'); if (!panel) return; if (!planCategoryFilter) { panel.innerHTML = '<p class="muted">选择训练类型后，可上传该类型的 Word、Excel 或文本资料。</p>'; return; } const materials = Store.read().trainingMaterials?.[planCategoryFilter] || []; panel.innerHTML = `<div class="category-material-head"><div><b>${categoryNames[planCategoryFilter]}资料</b><small>上传后会自动解析并保存在该训练类型下</small></div><label class="upload-material-btn">上传资料<input id="category-file-input" type="file" accept=".docx,.xlsx,.xls,.txt,.md" /></label></div>${materials.length ? materials.map(m => `<article class="material-item"><b>${esc(m.name)}</b><small>${m.words || 0} 个词汇 · ${new Date(m.savedAt).toLocaleDateString('zh-CN')}</small><p>${esc(m.text.slice(0, 260))}${m.text.length > 260 ? '…' : ''}</p></article>`).join('') : '<p class="muted material-empty">还没有该类型的资料。</p>'}`; $('#category-file-input').onchange = async event => { const file = event.target.files?.[0]; if (!file) return; try { const result = await extractFile(file); const parsed = Parser.parse(result.text); Store.saveCategoryMaterial(planCategoryFilter, { name: file.name, text: result.text, sections: extractSections(result.text), words: parsed.words.length, savedAt: Date.now() }); if (planCategoryFilter === 'vocabulary' && parsed.words.length) Store.importWords(parsed.words, `${categoryNames[planCategoryFilter]}：${file.name}`); toast(`已解析并保存${categoryNames[planCategoryFilter]}资料`); renderCategoryMaterial(); renderStats(); renderLinkedMaterials(); } catch (error) { toast(`资料解析失败：${error.message}`); } }; renderLinkedMaterials(); }
  // Selecting a training type should land on a date that actually has tasks for it.
  // Previously the plan page kept whatever date was already selected (often today),
  // so opening 口语训练 could show an empty task list even though the imported
  // schedule had oral tasks on another date.
  const chooseCategoryDate = category => {
    const today = dayKey(new Date());
    const dates = [...new Set(Store.read().plans.filter(plan => plan.active !== false).map(plan => {
      plan.category = plan.category || classifyPlanTask(plan.task);
      return plan.category === category ? plan.date : '';
    }).filter(Boolean))].sort();
    if (!dates.length) return;
    const nearest = dates.reduce((best, date) => {
      if (!best) return date;
      const distance = value => Math.abs(new Date(`${value}T12:00:00`) - new Date(`${today}T12:00:00`));
      return distance(date) < distance(best) ? date : best;
    }, '');
    $('#plan-date').value = dates.includes(today) ? today : nearest;
  };
  $$('[data-plan-category]').forEach(b => b.onclick = () => {
    planCategoryFilter = b.dataset.planCategory;
    chooseCategoryDate(planCategoryFilter);
    nav('plan');
    renderCategoryMaterial();
    renderPlan();
    renderLinkedMaterials();
  });
  function renderSpeakingStudy() {
    const panel = $('#speaking-study');
    if (!panel) return;
    panel.classList.toggle('hidden', planCategoryFilter !== 'speaking');
    if (planCategoryFilter !== 'speaking') { Speaking.stop(); return; }
    Speaking.stop();
    const date = $('#plan-date').value;
    const tasks = Store.read().plans.filter(p => p.date === date).sort((a,b) => (a.time || '').localeCompare(b.time || ''));
    const materials = Store.read().trainingMaterials?.speaking || [];
    const topics = Speaking.match(tasks, materials);
    const related = tasks.filter(p => classifyPlanTask(p.task) === 'speaking' || /题库.*(回答|题目)|选择\s*\d+\s*道|单词.*打卡/.test(p.task));
    panel.innerHTML = `<h3>${esc(date)} · 口语学习内容</h3><p class="muted">先查看当天计划，再匹配 Word 中的主题资料。</p>` +
      (related.length ? `<ol class="speaking-tasks">${related.map(p => `<li>${esc(p.time)} ${esc(p.task)}</li>`).join('')}</ol>` : '<p class="muted">此日期没有口语任务，请切换日期或导入学习计划。</p>') +
      (topics.length ? topics.map((topic, ti) => {
        const { study, expressions, answers } = Speaking.content(topic);
        const sections = [
          { title: '语料跟读', lines: study, audio: 'study' },
          { title: '精选表达跟读', lines: expressions.map(x => x.en), audio: 'expressions' },
          { title: '示范答案跟读', lines: answers.slice(0, 2).flatMap(a => [a.question, ...a.lines]), audio: 'answers' }
        ];
        return `<article class="speaking-topic"><h4>${esc(topic.title)}（${esc(topic.label)}）</h4><small>来源：${esc(topic.source)}</small>` + sections.map((s, si) => {
          const recorded = Store.read().speakingAudio?.[topic.title.toLowerCase()]?.[s.audio];
          const cloudFile = Store.read().speakingFiles?.[topic.title.toLowerCase()]?.[s.audio];
          return `<section class="speaking-section"><h4>${s.title}</h4>${cloudFile ? `<audio controls preload="none" data-cloud-audio="${esc(cloudFile.path)}"></audio>` : recorded ? `<audio controls preload="none" src="${esc(recorded)}"></audio>` : `<button class="speak-btn" data-speak="${ti}-${si}">播放英文跟读</button>`}<button class="stop-speak" data-stop>停止</button><label class="audio-upload">${recorded || cloudFile ? '更换录音' : '上传录音'}<input type="file" accept="audio/*,.wav,.mp3,.m4a" data-audio-topic="${esc(topic.title.toLowerCase())}" data-audio-kind="${s.audio}"></label><small class="speech-status" aria-live="polite"></small><details ${si === 0 ? 'open' : ''}><summary>查看跟读内容</summary><div class="speaking-lines">${esc(s.lines.join('\n'))}</div></details></section>`;
        }).join('') + '</article>';
      }).join('') : '<p class="muted">未匹配到对应主题。请在口语训练资料中上传包含该主题标题的 Word 文档。</p>');
    $$('[data-cloud-audio]').forEach(audio => audio.addEventListener('play', async () => {
      if (audio.src) return;
      try { audio.src = await Cloud.fileUrl(audio.dataset.cloudAudio); await audio.play(); }
      catch (error) { toast(`音频读取失败：${error.message}`); }
    }));
    const queues = topics.map(topic => { const c = Speaking.content(topic); return [c.study, c.expressions.map(x => x.en), c.answers.slice(0, 2).flatMap(a => [a.question, ...a.lines])]; });
    $$('[data-speak]').forEach(b => b.onclick = () => { const [ti, si] = b.dataset.speak.split('-').map(Number); Speaking.speak(queues[ti][si], b.parentElement.querySelector('.speech-status')); });
    $$('[data-stop]').forEach(b => b.onclick = () => { Speaking.stop(); b.parentElement.querySelector('audio')?.pause(); b.parentElement.querySelector('.speech-status').textContent = '已停止'; });
    $$('[data-audio-topic]').forEach(input => input.onchange = async () => {
      const file = input.files?.[0]; if (!file) return;
      if (file.size > 2 * 1024 * 1024) { toast('录音请控制在 2 MB 以内'); input.value = ''; return; }
      try {
        const record = await Cloud.uploadFile(file);
        const data = Store.read();
        data.speakingFiles = data.speakingFiles || {};
        data.speakingFiles[input.dataset.audioTopic] = { ...(data.speakingFiles[input.dataset.audioTopic] || {}), [input.dataset.audioKind]: record };
        Store.write(data);
        await pushCloudMetadata();
        toast('录音和资料记录已保存到云端'); renderSpeakingStudy();
      } catch (error) { toast(`录音云端保存失败：${importErrorMessage(error, 'upload audio')}`); }
    });
  }
  // Preserve original files alongside the parsed learning material.
  const extractFileLocally = extractFile;
  extractFile = async file => {
    const result = await extractFileLocally(file);
    const session = await Cloud.session();
    if (session) {
      try {
        const record = await Cloud.uploadFile(file);
        const data = Store.read();
        data.cloudFiles = [...(data.cloudFiles || []).filter(f => f.name !== record.name), record];
        Store.write(data);
        toast('原文件已上传云端');
      } catch (error) { toast(`文件云端上传失败：${error.message}`); }
    } else toast('文件已在本机解析，请登录后上传原文件');
    return result;
  };
  const renderPlanBase = renderPlan;
  const renderPlanWithSpeakingBase = () => { renderPlanBase(); renderSpeakingStudy(); };
  const activeCorpusSections = () => Store.read().materialSections.filter(section => section.active !== false);
  const materialMatchesFor = task => Corpus.matchTask(task, activeCorpusSections(), Store.read().taskMaterialLinks);
  const sourceSummary = match => `${match.section.sourceFileName} · ${match.section.contentType} · ${match.matchType}${match.duplicate ? ' · 重复内容' : ''}`;
  const englishLines = text => String(text || '').split(/\n+/).map(line => line.trim()).filter(line => /[A-Za-z]{2,}/.test(line));
  function renderMaterialCard(match, task, compact = false) {
    const item = match.section, savedAudio = Store.read().speakingFiles?.[`section:${item.id}`];
    const sourceFile = Store.read().files.find(file => file.id === item.sourceFileId);
    const sourceVersion = sourceFile?.versions?.at(-1);
    const lines = englishLines(item.originalContent);
    return `<article class="course-material"><div class="course-material-meta"><b>${esc(item.topic || item.sectionTitle || '语料内容')}</b><small>${esc(sourceSummary(match))} · 第 ${Number(item.paragraphIndex) + 1} 段</small></div><details ${compact ? '' : 'open'}><summary>${esc(item.sectionTitle || item.contentType)}</summary><div class="course-material-text">${esc(item.originalContent)}</div>${sourceVersion?.storagePath ? `<button class="source-open" data-cloud-download="${esc(sourceVersion.storagePath)}">打开原文件：${esc(item.sourceFileName)}</button>` : ''}</details><div class="course-material-actions">${savedAudio?.path ? `<audio controls preload="none" data-course-audio="${esc(savedAudio.path)}"></audio>` : lines.length ? `<button class="speak-btn" data-read-section="${esc(item.id)}">播放英文跟读</button>` : '<small>这段没有可朗读的英文</small>'}<label class="audio-upload">${savedAudio ? '更换录音' : '上传跟读录音'}<input type="file" accept="audio/*,.wav,.mp3,.m4a" data-section-audio="${esc(item.id)}"></label></div></article>`;
  }
  function renderTaskCourse() {
    const data = Store.read();
    $$('.plan-item').forEach(card => {
      const id = card.querySelector('[data-plan-toggle]')?.dataset.planToggle || card.querySelector('[data-plan-remove]')?.dataset.planRemove;
      const plan = data.plans.find(item => item.id === id); if (!plan) return;
      const task = { ...plan, currentContent: plan.currentContent || plan.task };
      const matches = materialMatchesFor(task);
      const content = document.createElement('div');
      content.className = 'task-course-content';
      if (matches.length) content.innerHTML = `<h4>匹配的学习资料（${matches.length}）</h4>${matches.map(match => renderMaterialCard(match, task, true)).join('')}`;
      const record = data.tasks.find(item => item.id === id);
      if (record?.contentVersions?.length > 1) content.innerHTML += `<details class="task-history"><summary>任务版本与历史内容</summary>${record.contentVersions.map((version, index) => `<p><b>版本 ${index + 1}</b> · ${new Date(version.changedAt || Date.now()).toLocaleString('zh-CN')}<br>${esc(version.content)}</p>`).join('')}</details>`;
      if (content.childElementCount) card.querySelector('.plan-item-content')?.append(content);
    });
    bindCourseAudio();
  }
  function bindCourseAudio() {
    $$('[data-course-audio]').forEach(audio => audio.addEventListener('play', async () => {
      if (audio.src) return;
      try { audio.src = await Cloud.fileUrl(audio.dataset.courseAudio); await audio.play(); }
      catch (error) { toast(`录音读取失败：${importErrorMessage(error, 'read cloud audio')}`); }
    }));
    $$('[data-cloud-download]').forEach(button => button.onclick = async () => {
      const tab = window.open('about:blank', '_blank');
      try { const url = await Cloud.fileUrl(button.dataset.cloudDownload); if (tab) tab.location.href = url; else window.location.href = url; }
      catch (error) { tab?.close(); toast(`原文件打开失败：${importErrorMessage(error, 'create signed file URL')}`); }
    });
    $$('[data-read-section]').forEach(button => button.onclick = () => {
      const item = activeCorpusSections().find(section => section.id === button.dataset.readSection);
      if (!item) return toast('这段语料已更新，请刷新课程');
      Speaking.speak(englishLines(item.originalContent), button.parentElement.querySelector('.speech-status'));
    });
    $$('[data-section-audio]').forEach(input => input.onchange = async () => {
      const file = input.files?.[0]; if (!file) return;
      try {
        const uploaded = await Cloud.uploadFile(file);
        const record = Store.saveUploadedAsset(file, { ...uploaded, kind: 'speaking-audio' });
        const data = Store.read(); data.speakingFiles = { ...(data.speakingFiles || {}), [`section:${input.dataset.sectionAudio}`]: record }; Store.write(data);
        await pushCloudMetadata(); toast('跟读录音已保存到云端'); renderPlan();
      } catch (error) { toast(`录音云端保存失败：${importErrorMessage(error, 'upload audio')}`); }
    });
  }
  function renderSpeakingStudy() {
    const panel = $('#speaking-study'); if (!panel) return;
    panel.classList.toggle('hidden', planCategoryFilter !== 'speaking');
    if (planCategoryFilter !== 'speaking') { Speaking.stop(); return; }
    Speaking.stop();
    const data = Store.read(), date = $('#plan-date').value;
    const tasks = data.plans.filter(item => item.date === date && item.active !== false && (item.category || classifyPlanTask(item.currentContent || item.task)) === 'speaking').sort((a, b) => (a.time || '').localeCompare(b.time || ''));
    const course = tasks.map(task => {
      const matches = materialMatchesFor({ ...task, currentContent: task.currentContent || task.task });
      return `<article class="speaking-topic"><h4>${task.time ? `${esc(task.time)} · ` : ''}${esc(task.task)}</h4>${matches.length ? matches.map(match => renderMaterialCard(match, task)).join('') : '<p class="muted">还没有找到匹配语料。可以在“任务与语料关联”中手动指定资料。</p>'}</article>`;
    }).join('');
    panel.innerHTML = `<h3>${esc(date)} · 口语学习内容</h3><p class="muted">课程按当天 Excel 任务，从所有 Word 语料文件中组装，并显示来源和匹配原因。</p>${course || '<p class="muted">这一天没有口语类任务。</p>'}`;
    bindCourseAudio();
  }
  function renderAssociationManager() {
    const host = $('#association-manager'); if (!host) return;
    const data = Store.read(), tasks = data.plans.filter(item => item.active !== false), sections = activeCorpusSections();
    const selectedId = $('#association-task')?.value;
    if (!tasks.length) { host.innerHTML = '<p class="muted">先导入 Excel 任务表，再管理任务与语料的关联。</p>'; return; }
    const taskId = tasks.some(item => item.id === selectedId) ? selectedId : tasks[0].id;
    const task = tasks.find(item => item.id === taskId);
    const matches = materialMatchesFor({ ...task, currentContent: task.currentContent || task.task });
    const options = sections.map(item => `<option value="${esc(item.id)}">${esc(item.sourceFileName)} · ${esc(item.topic || item.sectionTitle || item.contentType)} · ${Number(item.paragraphIndex) + 1}</option>`).join('');
    const pending = (data.pendingTaskReviews || []).filter(review => review.active !== false).map(review => `<article class="task-review"><b>需要确认一项可能修改的任务</b><p>${esc(review.incoming.task)}</p>${review.candidateIds.map(candidate => `<button class="secondary-btn" data-review-id="${esc(review.id)}" data-review-task="${esc(candidate.id)}">与旧任务合并：${esc(candidate.content)}</button>`).join('')}<button class="secondary-btn" data-review-id="${esc(review.id)}" data-review-task="">保留为新任务</button></article>`).join('');
    host.innerHTML = `${pending}<label class="association-label">选择任务<select id="association-task">${tasks.map(item => `<option value="${esc(item.id)}" ${item.id === taskId ? 'selected' : ''}>${esc(item.date)} · ${esc(item.currentContent || item.task)}</option>`).join('')}</select></label><div class="association-add"><select id="association-section"><option value="">选择一段资料</option>${options}</select><button id="association-add-button">手动关联</button></div><p class="muted">候选会标出来源、内容类型、匹配原因和重复情况。确认或设为优先后会同步到账号。</p>${matches.length ? matches.map(match => `<article class="association-item"><div><b>${esc(match.section.topic || match.section.sectionTitle || '无主题')}</b><small>${esc(sourceSummary(match))} · ${Math.round(match.score * 100)}%</small><details><summary>查看原文</summary><p>${esc(match.section.originalContent)}</p></details></div><div class="association-actions">${match.isManual ? '<span class="association-confirmed">已确认</span>' : `<button data-association-confirm="${esc(match.section.id)}">确认关联</button>`}${match.isManual && !match.isPrimary ? `<button data-association-primary="${esc(match.section.id)}">设为优先</button>` : match.isPrimary ? '<span>优先资料</span>' : ''}${match.linkId ? `<button class="association-remove" data-association-remove="${esc(match.linkId)}">解除</button>` : ''}</div></article>`).join('') : '<p class="muted">暂无自动匹配。可从上方手动选择资料关联。</p>'}`;
    $('#association-task').onchange = renderAssociationManager;
    $('#association-add-button').onclick = () => {
      const section = sections.find(item => item.id === $('#association-section').value); if (!section) return toast('请先选择一段语料');
      Store.saveTaskMaterialLink({ taskId, sectionId: section.id, sourceFileId: section.sourceFileId, topic: section.topic, matchType: 'manual', matchConfidence: 1, isManual: true, isPrimary: false });
      toast('语料关联已保存'); renderAssociationManager(); renderPlan();
    };
    $$('[data-association-confirm]').forEach(button => button.onclick = () => {
      const section = sections.find(item => item.id === button.dataset.associationConfirm);
      Store.saveTaskMaterialLink({ taskId, sectionId: section.id, sourceFileId: section.sourceFileId, topic: section.topic, matchType: 'manual', matchConfidence: 1, isManual: true, isPrimary: false });
      toast('已确认语料关联'); renderAssociationManager(); renderPlan();
    });
    $$('[data-association-primary]').forEach(button => button.onclick = () => {
      const section = sections.find(item => item.id === button.dataset.associationPrimary);
      Store.saveTaskMaterialLink({ taskId, sectionId: section.id, sourceFileId: section.sourceFileId, topic: section.topic, matchType: 'manual', matchConfidence: 1, isManual: true, isPrimary: true });
      toast('已设为优先资料'); renderAssociationManager(); renderPlan();
    });
    $$('[data-association-remove]').forEach(button => button.onclick = () => { Store.removeTaskMaterialLink(button.dataset.associationRemove); renderAssociationManager(); renderPlan(); });
    $$('[data-review-id]').forEach(button => button.onclick = () => { Store.resolveTaskReview(button.dataset.reviewId, button.dataset.reviewTask); toast('任务版本已确认'); renderAssociationManager(); renderPlan(); });
  }
  function renderCategoryMaterial() {
    const panel = $('#category-material-panel'); if (!panel) return;
    const data = Store.read(), records = data.files.filter(item => item.kind === 'material' && item.versions?.length);
    const taskFiles = data.files.filter(item => item.kind === 'task-workbook' && item.versions?.length);
    const selected = planCategoryFilter ? `${categoryNames[planCategoryFilter]}资料` : '语料库';
    const audioFiles = data.files.filter(item => item.kind === 'audio' && item.versions?.length);
    const versionList = file => `<details class="file-version-list"><summary>查看 ${file.versions.length} 个版本</summary>${file.versions.map(version => `<div><small>v${version.versionNumber || ''} · ${new Date(version.uploadedAt || Date.now()).toLocaleString('zh-CN')}</small>${version.storagePath ? `<button class="source-open" data-cloud-download="${esc(version.storagePath)}">打开原文件</button>` : '<small>仅本机版本</small>'}</div>`).join('')}</details>`;
    panel.innerHTML = `<div class="category-material-head"><div><b>${esc(selected)}</b><small>Word、表格和音频会保留版本并加入云端资料库</small></div><label class="upload-material-btn">上传资料<input id="category-file-input" type="file" accept=".xlsx,.xls,.docx,.txt,.md,.mp3,.wav,.m4a" /></label></div>${taskFiles.map(item => `<article class="material-item"><b>任务表：${esc(item.name)}</b><small>${item.versions.length} 次上传 · 当前 v${item.versions.at(-1).versionNumber || item.versions.length}</small><p>每次更新会按日期比较任务，并保留历史版本和学习进度。</p>${versionList(item)}</article>`).join('')}${records.length ? records.map(item => `<article class="material-item"><b>${esc(item.name)}</b><small>${item.versions.length} 个版本 · ${activeCorpusSections().filter(section => section.sourceFileId === item.id).length} 段当前语料</small>${versionList(item)}</article>`).join('') : '<p class="muted material-empty">还没有 Word 或表格语料。上传后会出现在每日任务关联结果中。</p>'}${audioFiles.map(item => `<article class="material-item"><b>${esc(item.name)}</b><small>云端音频 · ${item.versions.length} 个版本</small><audio controls preload="none" data-course-audio="${esc(item.versions.at(-1).storagePath || '')}"></audio></article>`).join('')}`;
    $('#category-file-input').onchange = event => processLibraryFile(event.target.files?.[0], planCategoryFilter, $('#file-status'));
  }
  async function uploadForAccount(file) {
    let signedIn;
    try { signedIn = await Cloud.session(); }
    catch (error) { error.uploadContext = { ...Cloud.diagnostics(), step: 'read authenticated session' }; throw error; }
    return signedIn ? Cloud.uploadFile(file) : null;
  }
  async function pushCloudMetadata() {
    const saved = await Cloud.push();
    if (!saved) throw Object.assign(new Error('登录状态已失效，user_data 未同步'), { uploadContext: { step: 'upsert public.user_data', ...Cloud.diagnostics() } });
    return true;
  }
  function importErrorMessage(error, stage = '') {
    const step = String(error?.uploadContext?.step || stage).toLowerCase();
    const message = String(error?.message || error || '').toLowerCase();
    const status = Number(error?.statusCode || error?.status || error?.context?.status || 0);
    if (/check authenticated user|not logged|请先登录/.test(step)) return '请先登录后上传云端文件';
    if (status === 401 || /invalid.*(jwt|token)|session.*(expired|missing)/.test(message)) return '登录状态无效或已过期，请重新登录后重试';
    if (/network|fetch|failed to fetch|load failed|timeout|网络/.test(message) || error instanceof TypeError && /upload|storage|signed|user_data|authenticated/.test(step)) return '网络请求失败，请检查网络后重试';
    if (/get authenticated user|read authenticated session/.test(step)) return '无法确认当前登录账号，请重新登录后重试';
    if (/read public\.user_data/.test(step)) return '无法读取 user_data 中的现有云端学习资料';
    if (/upsert public\.user_data/.test(step)) return '云端文件已上传，但学习资料元数据写入 user_data 失败';
    if (/storage upload|upload original|upload audio/.test(step) && (status === 403 || /row-level security|permission denied|not authorized|unauthorized/.test(message))) return 'Supabase Storage 权限拒绝了本次文件上传';
    if (status === 403 || /row-level security|permission denied|not authorized|unauthorized/.test(message)) return 'Supabase 拒绝了本次请求，请查看原始诊断信息';
    if (/parse excel|excel.*parse/.test(step)) return 'Excel 解析失败，请检查文件是否损坏或格式是否受支持';
    if (/parse docx|word.*parse|docx.*parse/.test(step)) return 'Word 文档解析失败，请检查 DOCX 文件是否损坏';
    if (/parse text/.test(step)) return '文本资料解析失败';
    if (/storage upload|upload original|upload audio/.test(step)) return 'Supabase Storage 文件上传失败';
    return error?.message || String(error || '操作失败');
  }
  const supabaseDiagnostic = error => error?.uploadContext || error?.statusCode || error?.status || error?.code
    ? `Supabase 原始诊断：${Cloud.describeError(error)}` : '';
  async function processLibraryFile(file, categoryHint = '', statusNode = $('#file-status')) {
    if (!file) return;
    const ext = file.name.toLowerCase().split('.').pop();
    let stage = 'parse local file';
    let uploaded = null, uploadError = null, localSaved = false;
    const tryCloudUpload = async () => {
      try { return await uploadForAccount(file); }
      catch (error) { uploadError = error; return null; }
    };
    statusNode.textContent = `正在解析 ${file.name}…`;
    try {
      const sourceId = Store.fileId(ext === 'xlsx' || ext === 'xls' ? 'spreadsheet' : 'material', file.name);
      let details = '';
      if (['mp3', 'wav', 'm4a'].includes(ext)) {
        stage = 'upload original audio to Supabase Storage';
        uploaded = await uploadForAccount(file);
        if (!uploaded) throw new Error('请先登录账号，再把音频保存到云端');
        stage = 'save audio metadata';
        const audioRecord = Store.saveUploadedAsset(file, { ...uploaded, kind: 'audio' });
        const data = Store.read(); data.audioAssets = [...(data.audioAssets || []).filter(item => item.id !== audioRecord.id), audioRecord]; Store.write(data);
        localSaved = true; stage = 'upsert file metadata in user_data';
        await pushCloudMetadata();
        details = '音频文件和资料记录已保存到云端。';
      } else if (ext === 'xlsx' || ext === 'xls') {
        stage = 'upload original Excel to Supabase Storage';
        uploaded = await tryCloudUpload();
        stage = 'parse Excel workbook';
        const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
        const parsed = TaskLibrary.parseWorkbook(workbook);
        const hash = await TaskLibrary.contentHash(file);
        if (parsed.tasks.length) {
          stage = 'save Excel version and tasks';
          const result = Store.saveTaskWorkbook(file, sourceId, uploaded?.path || '', hash, parsed);
          localSaved = true;
          details = `任务表 v${result.versionNumber}：新增 ${result.added.length}，修改 ${result.changed.length}，未变 ${result.unchanged.length}，缺失 ${result.missing.length}，重复行 ${result.duplicateCount}，待确认 ${result.review.length}。`;
        } else {
          stage = 'parse Excel material';
          const text = workbook.SheetNames.map(name => `【${name}】\n${XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, raw: false, defval: '' }).map(row => row.join(' | ')).join('\n')}`).join('\n\n');
          const category = categoryHint || categoryFromFileName(file.name);
          const parsedContent = Parser.parse(text);
          const versionId = `material-version-${crypto.randomUUID()}`;
          const indexed = Corpus.parseSpreadsheet(workbook, sourceId, versionId, file.name);
          stage = 'save Excel file metadata and corpus index';
          const saved = Store.saveMaterialFile(file, sourceId, uploaded?.path || '', await TaskLibrary.contentHash(file), indexed, versionId);
          localSaved = true;
          if (category) Store.saveCategoryMaterial(category, { id: sourceId, name: file.name, text, words: parsedContent.words.length, savedAt: Date.now(), cloudPath: uploaded?.path || '' });
          if (category === 'vocabulary' && parsedContent.words.length) Store.importWords(parsedContent.words, file.name);
          details = `已解析 ${parsedContent.words.length} 个词汇，索引 ${indexed.length} 行资料，版本 ${saved.version.versionNumber}。`;
        }
      } else if (ext === 'docx') {
        stage = 'upload original DOCX to Supabase Storage';
        uploaded = await tryCloudUpload();
        stage = 'parse DOCX document';
        const versionId = `material-version-${crypto.randomUUID()}`;
        const sections = await Corpus.parseDocx(file, sourceId, versionId);
        const text = (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value;
        const hash = await TaskLibrary.contentHash(file);
        stage = 'save DOCX version and corpus metadata';
        const saved = Store.saveMaterialFile(file, sourceId, uploaded?.path || '', hash, sections, versionId);
        localSaved = true;
        const category = categoryHint || categoryFromFileName(file.name);
        const parsedContent = Parser.parse(text);
        if (category) Store.saveCategoryMaterial(category, { id: sourceId, name: file.name, text, sections: [], words: parsedContent.words.length, savedAt: Date.now(), cloudPath: uploaded?.path || '' });
        if (category === 'vocabulary' && parsedContent.words.length) Store.importWords(parsedContent.words, file.name);
        details = `${saved.changed ? '更新' : '重复内容'}：${sections.length} 段已索引，版本 ${saved.version.versionNumber}。`;
      } else if (ext === 'txt' || ext === 'md') {
        stage = 'upload original text file to Supabase Storage';
        uploaded = await tryCloudUpload();
        stage = 'parse text content';
        const text = await file.text(), category = categoryHint || categoryFromFileName(file.name);
        const parsedContent = Parser.parse(text), versionId = `material-version-${crypto.randomUUID()}`;
        const indexed = Corpus.parseText(text, sourceId, versionId, file.name);
        stage = 'save text file metadata and corpus index';
        const saved = Store.saveMaterialFile(file, sourceId, uploaded?.path || '', await TaskLibrary.contentHash(file), indexed, versionId);
        localSaved = true;
        if (category) Store.saveCategoryMaterial(category, { id: sourceId, name: file.name, text, sections: [], words: parsedContent.words.length, savedAt: Date.now(), cloudPath: uploaded?.path || '' });
        if (category === 'vocabulary' && parsedContent.words.length) Store.importWords(parsedContent.words, file.name);
        $('#source-input').value = text;
        details = `已解析 ${parsedContent.words.length} 个词汇、${parsedContent.grammar.length} 个语法句式，索引 ${indexed.length} 段，版本 ${saved.version.versionNumber}。`;
      } else throw new Error('支持 .xlsx、.xls、.docx、.txt 和 .md 文件');
      if (uploaded) {
        stage = 'upsert file metadata in user_data';
        await pushCloudMetadata();
      }
      const cloudStatus = uploaded ? '原文件和学习数据已同步到云端。' : uploadError
        ? `已在本机解析保存，但没有同步到云端：${importErrorMessage(uploadError, stage)}。${supabaseDiagnostic(uploadError)}`
        : '当前仅保存在本机；登录账号并联网后上传，才能在其他设备访问。';
      statusNode.textContent = `${details} ${cloudStatus}`;
      toast(uploadError ? '本机解析已完成，云端上传失败' : details); renderStats(); renderPlan(); renderCategoryMaterial(); renderAssociationManager(); bindCourseAudio();
    } catch (error) {
      const failedStage = error?.uploadContext?.step || stage;
      const diagnostic = supabaseDiagnostic(error);
      const localNote = localSaved ? '本机资料已保存。' : '';
      const storageNote = uploaded ? '原文件已上传到 Storage；本次解析或 user_data 元数据保存未完整完成。' : '';
      const earlierUploadFailure = uploadError ? `前序 Storage 上传也失败：${importErrorMessage(uploadError, 'storage upload')}。${supabaseDiagnostic(uploadError)} ` : '';
      const failure = `导入失败（${failedStage}）：${importErrorMessage(error, failedStage)}。${localNote}${storageNote}${earlierUploadFailure}${diagnostic ? ` ${diagnostic}` : ''}`;
      statusNode.textContent = failure;
      console.error('Learning file import failed', { stage: failedStage, diagnostic: diagnostic || error?.message || String(error) });
      toast(failure);
    } finally { if (statusNode === $('#file-status')) $('#file-input').value = ''; }
  }
  $('#file-input').onchange = event => processLibraryFile(event.target.files?.[0]);
  renderLinkedMaterials = () => {};
  renderPlan = () => { renderPlanWithSpeakingBase(); renderTaskCourse(); renderAssociationManager(); };
  renderCategoryMaterial(); renderAccount(); renderPlan();
})();
