// Match the selected day's spreadsheet tasks to headings in imported speaking documents.
const Speaking = (() => {
  const key = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  function sections(text) {
    const result = []; let current;
    for (const raw of String(text || '').split(/\r?\n/)) {
      const line = raw.trim(); if (!line) continue;
      const heading = line.match(/^([A-Za-z][A-Za-z0-9 &'’_-]{1,80}?)\s*[（(]\s*(新题|旧题|保留题|换题|new|old)\s*[）)]\s*$/i);
      if (heading) { current = { title: heading[1].trim(), label: heading[2], lines: [] }; result.push(current); }
      else if (current) current.lines.push(line);
    }
    return result;
  }
  function match(tasks, materials) {
    const found = [];
    for (const task of tasks) {
      const text = String(task.task || '');
      for (const material of materials) for (const section of sections(material.text)) {
        const pattern = new RegExp('(^|[^a-z0-9])' + section.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+') + '(?=$|[^a-z0-9])', 'i');
        if (pattern.test(text) && !found.some(s => key(s.title) === key(section.title))) found.push({ ...section, source: material.name });
      }
    }
    return found;
  }
  function content(section) {
    const study = [], expressions = [], answers = []; let question = null;
    for (const line of section.lines) {
      const q = line.match(/^[（(]\d+[）)]\s*(.+[?？])\s*$/);
      if (q) { question = { question: q[1], lines: [] }; answers.push(question); continue; }
      if (question) { question.lines.push(line); continue; }
      study.push(line);
      const phrase = line.match(/^[•·●▪\-]\s*([A-Za-z][A-Za-z ’'\-]+)\s*([\u3400-\u9fff].*)$/);
      if (phrase && /\s/.test(phrase[1].trim())) expressions.push({ en: phrase[1].trim(), zh: phrase[2] });
    }
    return { study, expressions, answers };
  }
  function english(lines) {
    return lines.flatMap(line => {
      const clean = line.replace(/^[•·●▪\-]\s*/, '').replace(/^[\u3400-\u9fff]+[：:]\s*/, '');
      return (clean.match(/[A-Za-z][A-Za-z0-9 ,.'’!?;:\-]*/g) || []).map(s => s.trim()).filter(Boolean);
    });
  }
  let generation = 0;
  function stop() { generation++; if ('speechSynthesis' in window) window.speechSynthesis.cancel(); }
  function speak(lines, status) {
    if (!('speechSynthesis' in window)) { status.textContent = '当前浏览器不支持朗读，请使用支持语音合成的浏览器。'; return; }
    stop(); const token = generation; const queue = english(lines); let index = 0;
    if (!queue.length) { status.textContent = '此部分没有可朗读的英文。'; return; }
    const next = () => {
      if (token !== generation) return;
      if (index === queue.length) { status.textContent = '朗读完成'; return; }
      status.textContent = `朗读中 ${index + 1} / ${queue.length}`;
      const utterance = new SpeechSynthesisUtterance(queue[index++]);
      utterance.lang = 'en-GB'; utterance.rate = 0.85;
      const voice = window.speechSynthesis.getVoices().find(v => /^en[-_]GB/i.test(v.lang));
      if (voice) utterance.voice = voice;
      utterance.onend = next;
      utterance.onerror = () => { if (token === generation) status.textContent = '朗读未完成，请检查设备语音设置后重试。'; };
      window.speechSynthesis.speak(utterance);
    };
    next();
  }
  return { sections, match, content, english, speak, stop };
})();
