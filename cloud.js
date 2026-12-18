const Cloud = (() => {
  const URL = 'https://nmshvtctnwhqdwcofscm.supabase.co';
  const KEY = 'sb_publishable_7ziKE3H0t-J5kPq9JBtZgw_bpCEvlz-';
  const client = window.supabase?.createClient(URL, KEY);
  let syncing = false;
  const session = async () => (await client?.auth.getSession())?.data?.session || null;
  const passwordLogin = async (email, password) => client.auth.signInWithPassword({ email, password });
  const passwordSignup = async (email, password) => client.auth.signUp({ email, password });
  const signOut = async () => client.auth.signOut();
  const pull = async () => { const s = await session(); if (!s) return null; const { data, error } = await client.from('user_data').select('data').eq('user_id', s.user.id).maybeSingle(); if (error) throw error; return data?.data || null; };
  const push = async () => { if (syncing) return; const s = await session(); if (!s) return; syncing = true; try { const { error } = await client.from('user_data').upsert({ user_id: s.user.id, data: Store.read(), updated_at: new Date().toISOString() }); if (error) throw error; } finally { syncing = false; } };
  const merge = remote => { if (!remote) return false; const local = Store.read(); const merged = { ...local, ...remote, plans: remote.plans?.length ? remote.plans : local.plans, words: remote.words?.length ? remote.words : local.words, mastered: [...new Set([...(local.mastered || []), ...(remote.mastered || [])])], attempts: remote.attempts?.length >= local.attempts.length ? remote.attempts : local.attempts, wrong: remote.wrong || local.wrong }; Store.write(merged, { silent: true }); return true; };
  const sync = async () => { const remote = await pull(); if (remote) merge(remote); await push(); return !!remote; };
  const onAuth = callback => client?.auth.onAuthStateChange((_event, current) => callback(current));
  return { client, session, passwordLogin, passwordSignup, signOut, pull, push, sync, onAuth };
})();
