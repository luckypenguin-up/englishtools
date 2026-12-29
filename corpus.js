const Corpus = (() => {
  const normalize = value => String(value || '').normalize('NFKC').toLowerCase().replace(/[（(][^）)]*[）)]/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
  const hash = value => {
    let result = 2166136261;
    for (const char of String(value || '')) { result ^= char.codePointAt(0); result = Math.imul(result, 16777619); }
    return (result >>> 0).toString(16).padStart(8, '0');
  };
  const contentType = (text, heading = '', fileName = '') => {
    const value = `${fileName} ${heading} ${text}`.toLowerCase();
    if (/示范答案|sample\s*answer|model\s*answer|答案解析/.test(value)) return 'answer';
    if (/题库|question\s*bank|\bquestions?\b|\?\s*$|？\s*$/.test(value)) return 'question';
    if (/精选表达|表达|phrase|短语|句型/.test(value)) return 'expression';
    if (/单词|词汇|vocabulary|word\s*list|听写/.test(value)) return 'vocabulary';
    return 'corpus';
  };
  const topicFromTask = task => {
    const text = String(task || '').normalize('NFKC');
    const englishTopic = text.match(/([A-Za-z][A-Za-z0-9 &'’_-]{1,80})\s*[（(]\s*(?:新题|旧题|new|old)[^）)]*[）)]/iu);
    if (englishTopic) return englishTopic[1].trim();
    const parenthetical = text.match(/([\p{L}][\p{L}\p{N} &'’_-]{1,80})\s*[（(]\s*(?:新题|旧题|new|old)[^）)]*[）)]/iu);
    if (parenthetical) return parenthetical[1].replace(/^(?:先|自学|学习|练习|复习|完成)/u, '').trim();
    const quoted = text.match(/[《“"]([^》”"]{2,80})[》”"]/u);
    if (quoted) return quoted[1].trim();
    const englishAfterVerb = text.match(/(?:自学|学习|练习|复习|study|learn|practice)\s+([\p{L}][\p{L}\p{N} &'’_-]{1,80})/iu);
    return englishAfterVerb?.[1]?.replace(/中的语料|相关语料.*$/u, '').trim() || '';
  };
  const isTopicHeading = value => {
    const text = String(value || '').trim();
    if (!text || /^(目录|contents?|part\s*[123]|练习目标|学习目标|示范答案|精选表达)$/i.test(text)) return false;
    return /[（(]\s*(?:新题|旧题|new|old)[^）)]*[）)]/iu.test(text) || /^[\p{L}][\p{L}\p{N} &'’_-]{2,80}$/u.test(text);
  };
  const section = (content, blockType, paragraphIndex, topic, sectionTitle, headingPath, sourceFileId, sourceFileName, versionId) => ({
    id: `section-${sourceFileId}-${versionId}-${paragraphIndex}`,
    sourceFileId, sourceFileName, versionId, topic: topic || '', sectionTitle: sectionTitle || '', headingPath,
    paragraphIndex, blockType, contentType: contentType(content, `${sectionTitle || ''} ${headingPath.join(' ')}`, sourceFileName),
    originalContent: content, contentHash: hash(content), active: true, createdAt: Date.now(), updatedAt: Date.now()
  });
  async function parseDocx(file, sourceFileId, versionId) {
    if (!window.mammoth) throw new Error('Word 解析器尚未加载，请联网刷新后再试');
    const { value } = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
    const doc = new DOMParser().parseFromString(value, 'text/html');
    const sections = [], headingStack = [];
    let topic = '', paragraphIndex = 0;
    const add = (content, blockType, title = '') => {
      const clean = String(content || '').trim();
      if (!clean) return;
      sections.push(section(clean, blockType, paragraphIndex++, topic, title || headingStack.at(-1)?.text || '', headingStack.map(item => item.text), sourceFileId, file.name, versionId));
    };
    const visit = node => {
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const tag = node.tagName.toLowerCase();
      const level = /^h[1-6]$/.test(tag) ? Number(tag[1]) : 0;
      if (level) {
        const text = node.innerText.trim();
        while (headingStack.length && headingStack.at(-1).level >= level) headingStack.pop();
        headingStack.push({ level, text });
        if (isTopicHeading(text)) {
          const candidate = text.match(/^(.+?)\s*[（(]\s*(?:新题|旧题|new|old)[^）)]*[）)]$/iu);
          topic = (candidate?.[1] || text).trim();
        }
        add(text, 'heading', text);
        return;
      }
      if (tag === 'table') {
        node.querySelectorAll('tr').forEach(row => {
          const cells = [...row.querySelectorAll('th,td')].map(cell => cell.innerText.trim()).filter(Boolean);
          if (cells.length) add(cells.join(' | '), 'table-row');
        });
        return;
      }
      if (tag === 'p') { add(node.innerText, 'paragraph'); return; }
      if (tag === 'li') { add(node.innerText, 'list'); return; }
      [...node.children].forEach(visit);
    };
    [...doc.body.children].forEach(visit);
    return sections;
  }
  function parseSpreadsheet(workbook, sourceFileId, versionId, fileName) {
    const sections = []; let paragraphIndex = 0;
    workbook.SheetNames.forEach(sheetName => {
      const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, raw: false, defval: '' });
      rows.forEach(row => {
        const content = row.map(value => String(value || '').trim()).filter(Boolean).join(' | ');
        if (content) sections.push(section(content, 'table-row', paragraphIndex++, sheetName, sheetName, [sheetName], sourceFileId, fileName, versionId));
      });
    });
    return sections;
  }
  function parseText(text, sourceFileId, versionId, fileName) {
    const sections = []; let paragraphIndex = 0, topic = '', title = '';
    String(text || '').split(/\r?\n/).forEach(line => {
      const value = line.trim(); if (!value) return;
      const heading = value.match(/^#{1,6}\s+(.+)$/);
      if (heading) { title = heading[1].trim(); topic = title; }
      sections.push(section(heading?.[1] || value, heading ? 'heading' : 'paragraph', paragraphIndex++, topic, title, title ? [title] : [], sourceFileId, fileName, versionId));
    });
    return sections;
  }
  const matchTask = (task, sections, links = []) => {
    const manual = links.filter(link => link.taskId === task.id && link.active !== false);
    const taskText = task.currentContent || task.task || '';
    const topic = topicFromTask(taskText);
    const normalizedTopic = normalize(topic);
    const candidates = sections.filter(item => item.active !== false).map(item => {
      const linked = manual.find(link => link.sectionId === item.id || link.sourceFileId === item.sourceFileId && (!link.sectionId || normalize(link.topic) === normalize(item.topic)));
      const haystack = `${item.topic} ${item.sectionTitle} ${item.headingPath?.join(' ') || ''} ${item.originalContent}`;
      const normalizedHaystack = normalize(haystack);
      const exact = normalizedTopic && normalize(item.topic) === normalizedTopic;
      const normalized = normalizedTopic && normalizedHaystack.includes(normalizedTopic);
      const context = topic ? TaskLibrary.similarity(topic, haystack) : TaskLibrary.similarity(taskText, haystack);
      const intent = /题库|题目|问题|question/i.test(taskText) && item.contentType === 'question' || /单词|词汇|听写|vocabulary/i.test(taskText) && item.contentType === 'vocabulary';
      const score = linked ? 1 : exact ? 1 : normalized ? 0.9 : intent ? Math.max(context, 0.42) : context;
      if (!linked && score < 0.22) return null;
      return { section: item, score, matchType: linked ? '人工确认' : exact ? '主题完全匹配' : normalized ? '标题规范化匹配' : '正文上下文匹配', isManual: Boolean(linked), isPrimary: Boolean(linked?.isPrimary), linkId: linked?.id };
    }).filter(Boolean).sort((a, b) => Number(b.isManual) - Number(a.isManual) || Number(b.isPrimary) - Number(a.isPrimary) || b.score - a.score);
    const seen = new Set();
    return candidates.map(item => { const duplicate = seen.has(item.section.contentHash); seen.add(item.section.contentHash); return { ...item, duplicate }; });
  };
  return { normalize, hash, topicFromTask, parseDocx, parseSpreadsheet, parseText, matchTask };
})();
