const TaskLibrary = (() => {
  const normalize = value => String(value ?? '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
  const taskType = value => {
    const text = normalize(value);
    if (/口语|speaking|语料|发语音|语音打卡|part\s*[123]/i.test(text)) return 'speaking';
    if (/单词|词汇|vocabulary|听写|list\s*\d/i.test(text)) return 'vocabulary';
    if (/听力|listening|精听|剑桥/i.test(text)) return 'listening';
    if (/阅读|reading|passage/i.test(text)) return 'reading';
    if (/写作|writing|作文/i.test(text)) return 'writing';
    if (/复盘|错题|review/i.test(text)) return 'review';
    return 'general';
  };
  const dateKey = (value, year = new Date().getFullYear()) => {
    if (value instanceof Date && !Number.isNaN(value.valueOf())) return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
    if (typeof value === 'number' && window.XLSX?.SSF?.parse_date_code) {
      const parsed = XLSX.SSF.parse_date_code(value);
      if (parsed) return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
    const text = String(value ?? '').normalize('NFKC').trim();
    let match = text.match(/^(?:(\d{4})\s*[-/.年]\s*)?(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*日?(?:\s*周[一二三四五六日天])?$/);
    if (!match) match = text.match(/^(\d{1,2})月(\d{1,2})日?$/);
    if (!match) return '';
    const y = Number(match[1] || year), month = Number(match[2]), day = Number(match[3]);
    const date = new Date(y, month - 1, day);
    if (date.getFullYear() !== y || date.getMonth() !== month - 1 || date.getDate() !== day) return '';
    return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  };
  const parseWorkbook = (workbook, year) => {
    const rowsOut = [], duplicates = [];
    workbook.SheetNames.forEach(sheetName => {
      const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, raw: false, defval: '' });
      let dateColumns = [];
      rows.forEach((row, rowIndex) => {
        const detected = row.map((cell, index) => ({ date: dateKey(cell, year), index })).filter(x => x.date);
        if (detected.length) { dateColumns = detected; return; }
        if (!dateColumns.length) return;
        const time = String(row[0] ?? '').normalize('NFKC').trim();
        dateColumns.forEach(({ date, index }) => {
          const task = String(row[index] ?? '').trim();
          if (!task || /^(时间|日期)$/i.test(task)) return;
          rowsOut.push({ date, time, task, type: taskType(task), sourceSheet: sheetName, sourceRow: rowIndex + 1 });
        });
      });
    });
    const seen = new Set(), tasks = [], occurrences = new Map();
    rowsOut.forEach(task => {
      const key = `${task.date}|${normalize(task.time)}|${normalize(task.task)}`;
      if (seen.has(key)) { duplicates.push(task); return; }
      seen.add(key);
      const slot = `${task.date}|${normalize(task.time)}`;
      const ordinal = occurrences.get(slot) || 0;
      occurrences.set(slot, ordinal + 1);
      tasks.push({ ...task, ordinal, identity: `${slot}|${ordinal}` });
    });
    return { tasks, duplicates };
  };
  const tokens = value => new Set(normalize(value).split(/[^\p{L}\p{N}]+/u).filter(x => x.length > 1));
  const similarity = (a, b) => {
    const left = tokens(a), right = tokens(b);
    if (!left.size || !right.size) return 0;
    let common = 0; left.forEach(token => { if (right.has(token)) common++; });
    return common / (left.size + right.size - common);
  };
  const safeId = value => String(value).normalize('NFKC').replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-|-$/g, '').slice(0, 100);
  const hashText = value => {
    let hash = 2166136261;
    for (const char of String(value || '')) { hash ^= char.codePointAt(0); hash = Math.imul(hash, 16777619); }
    return (hash >>> 0).toString(16);
  };
  const stableId = task => `task-${safeId(task.date)}-${safeId(normalize(task.time) || 'any')}-${Number(task.ordinal || 0)}`;
  const contentHash = async file => {
    const bytes = await file.arrayBuffer();
    if (crypto.subtle) {
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
    }
    let hash = 2166136261;
    for (const byte of new Uint8Array(bytes)) { hash ^= byte; hash = Math.imul(hash, 16777619); }
    return (hash >>> 0).toString(16);
  };
  const reconcile = (current, incoming, versionId, sourceFileId) => {
    const old = current || [], used = new Set(), next = [];
    const changes = { added: [], changed: [], unchanged: [], missing: [], review: [] };
    const matchedTaskIds = new Set();
    incoming.forEach(source => {
      const primaryId = stableId(source);
      let prior = old.find(item => item.id === primaryId && item.sourceFileId === sourceFileId && !used.has(item.id));
      let matchType = prior ? 'stable-position' : '';
      if (prior && prior.currentContent !== source.task && similarity(prior.currentContent, source.task) < 0.12) {
        const replaced = prior;
        prior = null; matchType = '';
        changes.review.push({ incoming: source, candidateIds: [{ id: replaced.id, content: replaced.currentContent, confidence: similarity(replaced.currentContent, source.task) }] });
      }
      if (!prior) {
        const candidates = old.filter(item => item.active !== false && item.sourceFileId === sourceFileId && item.date === source.date && normalize(item.time) === normalize(source.time) && !used.has(item.id));
        const ranked = candidates.map(item => ({ item, score: similarity(item.currentContent, source.task) })).sort((a, b) => b.score - a.score);
        if (ranked.length && ranked[0].score >= 0.5 && (ranked.length === 1 || ranked[0].score - ranked[1].score >= 0.15)) { prior = ranked[0].item; matchType = 'content-similarity'; }
        else if (ranked.length && !changes.review.some(review => review.incoming === source)) changes.review.push({ incoming: source, candidateIds: ranked.map(item => ({ id: item.item.id, content: item.item.currentContent, confidence: item.score })) });
      }
      if (prior) {
        used.add(prior.id); matchedTaskIds.add(prior.id);
        const same = prior.currentContent === source.task;
        const updated = { ...prior, date: source.date, time: source.time, type: source.type, sourceFileId, source: { sheet: source.sourceSheet, row: source.sourceRow }, active: prior.removedByUser ? false : true, lastSeenVersion: versionId };
        if (!same) {
          updated.contentVersions = [...(prior.contentVersions || [{ versionId: prior.lastSeenVersion || '', content: prior.currentContent, changedAt: prior.createdAt || Date.now() }]), { versionId, content: source.task, changedAt: Date.now() }];
          updated.currentContent = source.task; updated.updatedAt = Date.now();
          changes.changed.push({ id: prior.id, matchType, previous: prior.currentContent, current: source.task });
        } else changes.unchanged.push(prior.id);
        next.push(updated);
        return;
      }
      let id = primaryId;
      if (old.some(item => item.id === id) || next.some(item => item.id === id)) id = `${primaryId}-${hashText(source.task)}`;
      const task = { id, sourceFileId, date: source.date, time: source.time, type: source.type, currentContent: source.task, contentVersions: [{ versionId, content: source.task, changedAt: Date.now() }], active: true, progress: { done: false }, createdAt: Date.now(), updatedAt: Date.now(), source: { sheet: source.sourceSheet, row: source.sourceRow } };
      next.push(task); changes.added.push(id);
      const pending = changes.review.find(review => review.incoming === source);
      if (pending) pending.provisionalTaskId = id;
    });
    old.forEach(task => {
      if (used.has(task.id)) return;
      if (task.sourceFileId !== sourceFileId) { next.push(task); return; }
      if (task.active !== false) changes.missing.push(task.id);
      next.push({ ...task, active: false, absentFromVersion: versionId, updatedAt: Date.now() });
    });
    return { tasks: next, changes, matchedTaskIds: [...matchedTaskIds] };
  };
  return { normalize, taskType, dateKey, parseWorkbook, similarity, stableId, contentHash, reconcile };
})();
