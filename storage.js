const Store = (() => {
  const KEY = 'lingualoop-v1';
  const initial = () => ({ material: '', words: [], grammar: [], mastered: [], attempts: [], wrong: [], plans: [], lastStudy: '', streak: 0 });
  const read = () => { try { return { ...initial(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return initial(); } };
  const write = (data, options = {}) => { localStorage.setItem(KEY, JSON.stringify(data)); if (!options.silent) window.dispatchEvent(new CustomEvent('store-change')); };
  const saveMaterial = data => { const old = read(); write({ ...old, ...data, mastered: [], attempts: [], wrong: [] }); };
  const studyToday = () => { const d = read(), today = new Date().toDateString(); if (d.lastStudy !== today) { const yesterday = new Date(Date.now() - 864e5).toDateString(); d.streak = d.lastStudy === yesterday ? d.streak + 1 : 1; d.lastStudy = today; write(d); } };
  const markMastered = word => { const d = read(); if (!d.mastered.includes(word)) d.mastered.push(word); write(d); };
  const importWords = (words, source) => { const d = read(); const known = new Set(d.words.map(x => x.word.toLowerCase())); const fresh = words.filter(x => !known.has(x.word.toLowerCase())); d.words.push(...fresh); d.vocabularySources = [...new Set([...(d.vocabularySources || []), source])]; write(d); return fresh.length; };
  const record = (question, correct, category) => { const d = read(); d.attempts.push({ correct, category, at: Date.now() }); if (!correct && !d.wrong.some(x => x.id === question.id)) d.wrong.unshift({ ...question, nextReview: Date.now() + 3 * 864e5 }); if (correct) d.wrong = d.wrong.filter(x => x.id !== question.id); write(d); studyToday(); };
  const addPlan = (date, task) => { const d = read(); d.plans.unshift({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, date, time: '', task, done: false, createdAt: Date.now() }); write(d); };
  const importPlans = plans => { const d = read(); const known = new Set(d.plans.map(x => x.id)); const fresh = plans.filter(x => !known.has(x.id)); d.plans.push(...fresh); write(d); return fresh.length; };
  const saveCategoryMaterial = (category, material) => { const d = read(); d.trainingMaterials = d.trainingMaterials || {}; d.trainingMaterials[category] = [...(d.trainingMaterials[category] || []).filter(x => x.name !== material.name), material]; write(d); };
  const togglePlan = id => { const d = read(); const plan = d.plans.find(x => x.id === id); if (plan) { plan.done = !plan.done; plan.doneAt = plan.done ? Date.now() : null; write(d); } };
  const removePlan = id => { const d = read(); d.plans = d.plans.filter(x => x.id !== id); write(d); };
  const seedPlans = plans => { const d = read(); if (d.planSeeded) return; const known = new Set(d.plans.map(x => x.id)); d.plans.push(...plans.filter(x => !known.has(x.id))); d.planSeeded = true; write(d); };
  const upsertPlan = plan => { const d = read(); const existing = d.plans.find(x => x.id === plan.id); if (existing) Object.assign(existing, { ...plan, done: existing.done, doneAt: existing.doneAt }); else d.plans.push(plan); write(d); };
  return { read, write, saveMaterial, studyToday, markMastered, importWords, record, addPlan, importPlans, saveCategoryMaterial, togglePlan, removePlan, seedPlans, upsertPlan, clear: () => localStorage.removeItem(KEY) };
})();
