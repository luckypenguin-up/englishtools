const Parser = (() => {
  const stop = new Set('the a an and or but of in on at to for with from by is are was were be been being it this that these those i you he she we they my your his her our their as not do does did have has had will would can could should may might'.split(' '));
  const sentenceSplit = text => text.replace(/\r/g, '').split(/(?<=[.!?])\s+|\n+/).map(x => x.trim()).filter(x => /[a-zA-Z]/.test(x));
  const parse = text => {
    const definitions = {}; const lines = text.split(/\r?\n/);
    lines.forEach(line => { const m = line.match(/^\s*[-*]?\s*([A-Za-z][A-Za-z'-]{1,})\s*(?:[:：—–-])\s*(.+)$/); if (m && /[\u4e00-\u9fff]/.test(m[2])) definitions[m[1].toLowerCase()] = m[2].trim(); });
    const sentences = sentenceSplit(text).filter(s => !/^\s*[-*]?\s*[A-Za-z][A-Za-z'-]{1,}\s*[:：—–-]\s*[\u4e00-\u9fff]/.test(s));
    const counts = {}; text.match(/[A-Za-z][A-Za-z'-]*/g)?.forEach(w => { w = w.toLowerCase(); if (w.length > 2 && !stop.has(w)) counts[w] = (counts[w] || 0) + 1; });
    const words = Object.keys(counts).map(word => ({ word, definition: definitions[word] || '', sentence: sentences.find(s => new RegExp(`\\b${word}\\b`, 'i').test(s)) || '' })).sort((a,b) => b.definition.length - a.definition.length || b.sentence.length - a.sentence.length).slice(0, 250);
    const grammar = sentences.filter(s => /\b(who|which|that|because|although|when|while|if|since|unless|where|after|before)\b/i.test(s) || /\b(have|has|had|will|would|could|should|can|might|was|were)\b/i.test(s)).map((sentence, i) => ({ id: `g-${i}-${sentence.length}`, sentence }));
    return { words, grammar, sentences };
  };
  return { parse };
})();
