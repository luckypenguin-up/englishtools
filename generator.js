const Generator = (() => {
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  const shuffle = arr => [...arr].sort(() => Math.random() - .5);
  const flash = words => { const w = pick(words); return { id: `f-${w.word}`, type: 'flash', word: w.word, definition: w.definition || '资料中未提供释义', sentence: w.sentence }; };
  const spelling = words => { const candidates = words.filter(w => w.sentence); const w = pick(candidates); return w && { id: `s-${w.word}-${w.sentence}`, type: 'spelling', word: w.word, sentence: w.sentence.replace(new RegExp(`\\b${w.word}\\b`, 'i'), '_______'), answer: w.word }; };
  const meaning = words => { const candidates = words.filter(w => w.definition); const w = pick(candidates); if (!w || candidates.length < 4) return null; return { id: `m-${w.word}`, type: 'meaning', word: w.word, answer: w.definition, options: shuffle([w.definition, ...shuffle(candidates.filter(x => x.word !== w.word)).slice(0, 3).map(x => x.definition)]) }; };
  const grammar = items => { const g = pick(items); if (!g) return null; const match = g.sentence.match(/\b(who|which|that|because|although|when|while|if|since|unless|where|after|before)\b/i); if (match) return { id: `c-${g.id}`, type: 'grammar', kind: 'clause', sentence: g.sentence.replace(new RegExp(`\\b${match[0]}\\b`, 'i'), '_______'), answer: match[0], original: g.sentence }; const verbs = g.sentence.match(/\b(have|has|had|will|would|could|should|can|might|was|were)\b/i); if (verbs) return { id: `e-${g.id}`, type: 'grammar', kind: 'error', sentence: g.sentence.replace(new RegExp(`\\b${verbs[0]}\\b`, 'i'), '_______'), answer: verbs[0], original: g.sentence }; return null; };
  return { flash, spelling, meaning, grammar };
})();
