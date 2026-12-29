const Cloud = (() => {
  const SUPABASE_URL = 'https://nmshvtctnwhqdwcofscm.supabase.co';
  const PROJECT_HOST = 'nmshvtctnwhqdwcofscm.supabase.co';
  const KEY = 'sb_publishable_7ziKE3H0t-J5kPq9JBtZgw_bpCEvlz-';
  const client = window.supabase?.createClient(SUPABASE_URL, KEY);
  const bucket = 'learning-files';
  let pushQueue = Promise.resolve();
  const safeFileName = name => {
    const normalized = String(name || 'learning-file').normalize('NFKC')
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .replace(/[\\/:*?"<>|#%]/g, '_')
      .replace(/\s+/g, ' ').trim()
      .replace(/^\.+/, '').replace(/[. ]+$/, '').slice(0, 120);
    return normalized || 'learning-file';
  };
  const withContext = (error, context) => {
    const result = error instanceof Error ? error : new Error(String(error || 'Supabase request failed'));
    result.uploadContext = { ...result.uploadContext, ...context };
    return result;
  };
  const session = async () => {
    if (!client) return null;
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    return data.session || null;
  };
  const currentUser = async () => {
    if (!client) throw clientError();
    const { data, error } = await client.auth.getUser();
    if (error) throw error;
    return data?.user || null;
  };
  const clientError = () => new Error('Supabase 客户端尚未加载，请联网后刷新页面');
  const describeError = error => {
    const details = {
      step: error?.uploadContext?.step || 'Supabase request',
      project: error?.uploadContext?.project || PROJECT_HOST,
      bucket: error?.uploadContext?.bucket || '',
      path: error?.uploadContext?.path || '',
      userId: error?.uploadContext?.userId || '',
      statusCode: error?.statusCode || error?.status || error?.context?.status || '',
      errorCode: error?.error?.code || error?.error || error?.code || error?.name || '',
      message: error?.message || String(error),
      details: error?.details || error?.hint || ''
    };
    return JSON.stringify(details);
  };
  const passwordLogin = (email, password) => client ? client.auth.signInWithPassword({ email, password }) : Promise.resolve({ error: clientError() });
  const passwordSignup = (email, password) => client ? client.auth.signUp({ email, password }) : Promise.resolve({ error: clientError() });
  const signOut = () => client ? client.auth.signOut() : Promise.resolve({ error: clientError() });
  const uploadFile = async file => {
    let user;
    try { user = await currentUser(); }
    catch (error) { throw withContext(error, { step: 'get authenticated user', project: PROJECT_HOST, bucket }); }
    if (!user?.id) throw withContext(new Error('请先登录后上传云端文件'), { step: 'check authenticated user', project: PROJECT_HOST, bucket });
    const originalName = safeFileName(file?.name);
    const dot = originalName.lastIndexOf('.');
    const extension = dot > 0 ? originalName.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) : '';
    const stem = (dot > 0 ? originalName.slice(0, dot) : originalName).slice(0, 70) || 'learning-file';
    const fileId = crypto.randomUUID();
    const fileName = `${stem}-${fileId}${extension ? `.${extension}` : ''}`;
    const path = `${user.id}/${fileName}`;
    const uploadContext = { step: 'storage upload', project: PROJECT_HOST, bucket, path, userId: user.id };
    let result;
    try { result = await client.storage.from(bucket).upload(path, file, { contentType: file.type || 'application/octet-stream', cacheControl: '3600', upsert: false }); }
    catch (error) { throw withContext(error, uploadContext); }
    if (result.error) throw withContext(result.error, uploadContext);
    return { id: `file-${fileId}`, path: result.data?.path || path, name: file?.name || originalName, size: file?.size || 0, type: file?.type || 'application/octet-stream', savedAt: Date.now(), ownerId: user.id };
  };
  const fileUrl = async path => {
    const { data, error } = await client.storage.from(bucket).createSignedUrl(path, 3600);
    if (error) throw error;
    return data.signedUrl;
  };
  const pull = async () => {
    const user = await currentUser(); if (!user?.id) return null;
    const { data, error } = await client.from('user_data').select('data').eq('user_id', user.id).maybeSingle();
    if (error) throw error;
    return data?.data || null;
  };
  const unionById = (left = [], right = []) => {
    const map = new Map();
    [...left, ...right].forEach(item => {
      if (!item) return;
      const key = item.id || JSON.stringify(item);
      map.set(key, { ...(map.get(key) || {}), ...item });
    });
    return [...map.values()];
  };
  const mergeStamped = (left = [], right = []) => {
    const map = new Map();
    [...left, ...right].forEach(item => {
      if (!item) return;
      const key = item.id || JSON.stringify(item), previous = map.get(key);
      if (!previous) { map.set(key, item); return; }
      const stamp = value => Number(value.updatedAt || value.statusChangedAt || value.removedAt || value.savedAt || value.uploadedAt || value.createdAt || 0);
      const winner = stamp(item) >= stamp(previous) ? item : previous;
      map.set(key, { ...previous, ...item, ...(stamp(item) > stamp(previous) ? item : previous) });
    });
    return [...map.values()];
  };
  const latest = (left, right, key = 'updatedAt') => Number(right?.[key] || 0) >= Number(left?.[key] || 0) ? right : left;
  const mergeTask = (left, right) => {
    const winner = latest(left, right);
    return { ...left, ...right, ...winner,
      contentVersions: unionById(left.contentVersions, right.contentVersions),
      progress: latest(left.progress || {}, right.progress || {}, 'updatedAt'),
      notes: [...new Set([...(left.notes || []), ...(right.notes || [])])],
      userSentences: [...new Set([...(left.userSentences || []), ...(right.userSentences || [])])],
      recordings: unionById(left.recordings, right.recordings),
      updatedAt: Math.max(Number(left.updatedAt || 0), Number(right.updatedAt || 0))
    };
  };
  const mergeFile = (left, right) => {
    const winner = latest(left, right, 'updatedAt');
    const versions = unionById(left.versions, right.versions).sort((a, b) => Number(a.versionNumber || 0) - Number(b.versionNumber || 0) || Number(a.uploadedAt || 0) - Number(b.uploadedAt || 0));
    if (versions.length) versions.forEach((version, index) => { version.isActive = index === versions.length - 1; });
    return { ...left, ...right, ...winner, versions };
  };
  const merge = remote => {
    if (!remote) return false;
    const local = Store.read(), merged = { ...local, ...remote };
    for (const key of ['tasks']) {
      const map = new Map();
      [...(local[key] || []), ...(remote[key] || [])].forEach(item => map.set(item.id, map.has(item.id) ? mergeTask(map.get(item.id), item) : item));
      merged[key] = [...map.values()];
    }
    merged.plans = mergeStamped(local.plans, remote.plans);
    for (const key of ['words', 'grammar', 'wrong', 'attempts', 'taskHistory']) merged[key] = mergeStamped(local[key], remote[key]);
    merged.taskFileVersions = mergeStamped(local.taskFileVersions, remote.taskFileVersions);
    const latestTaskVersionByFile = new Map();
    merged.taskFileVersions.forEach(version => {
      const previous = latestTaskVersionByFile.get(version.fileId);
      if (!previous || Number(version.versionNumber || 0) > Number(previous.versionNumber || 0) || Number(version.versionNumber || 0) === Number(previous.versionNumber || 0) && Number(version.uploadedAt || 0) > Number(previous.uploadedAt || 0)) latestTaskVersionByFile.set(version.fileId, version);
    });
    merged.taskFileVersions.forEach(version => { version.isActive = latestTaskVersionByFile.get(version.fileId)?.id === version.id; });
    merged.pendingTaskReviews = mergeStamped(local.pendingTaskReviews, remote.pendingTaskReviews).filter(review => review.active !== false);
    merged.materialSections = mergeStamped(local.materialSections, remote.materialSections);
    merged.taskMaterialLinks = mergeStamped(local.taskMaterialLinks, remote.taskMaterialLinks);
    const fileMap = new Map();
    [...(local.files || []), ...(remote.files || [])].forEach(item => fileMap.set(item.id, fileMap.has(item.id) ? mergeFile(fileMap.get(item.id), item) : item));
    merged.files = [...fileMap.values()];
    merged.mastered = [...new Set([...(local.mastered || []), ...(remote.mastered || [])])];
    for (const key of ['speakingAudio', 'speakingFiles']) {
      merged[key] = { ...(local[key] || {}), ...(remote[key] || {}) };
      for (const topic of new Set([...Object.keys(local[key] || {}), ...Object.keys(remote[key] || {})])) {
        const left = local[key]?.[topic] || {}, right = remote[key]?.[topic] || {}, items = { ...left };
        Object.entries(right).forEach(([name, value]) => { items[name] = left[name] && typeof left[name] === 'object' && typeof value === 'object' ? latest(left[name], value, 'savedAt') : value; });
        merged[key][topic] = items;
      }
    }
    const categories = new Set([...Object.keys(local.trainingMaterials || {}), ...Object.keys(remote.trainingMaterials || {})]);
    merged.trainingMaterials = {};
    categories.forEach(category => { merged.trainingMaterials[category] = mergeStamped(local.trainingMaterials?.[category], remote.trainingMaterials?.[category]); });
    merged.cloudFiles = mergeStamped(local.cloudFiles, remote.cloudFiles);
    merged.audioAssets = mergeStamped(local.audioAssets, remote.audioAssets);
    const taskById = new Map(merged.tasks.map(task => [task.id, task]));
    merged.plans = merged.plans.map(plan => {
      const task = taskById.get(plan.id);
      if (!task) return plan;
      const progress = task.progress || {};
      return { ...plan, task: task.currentContent || plan.task, currentContent: task.currentContent || plan.currentContent, category: task.type || plan.category, done: Boolean(progress.done), doneAt: progress.doneAt || null, active: task.active !== false };
    });
    Store.write(merged, { silent: true });
    return true;
  };
  const sync = async () => { const remote = await pull(); if (remote) merge(remote); await push(); return Boolean(remote); };
  const push = () => {
    pushQueue = pushQueue.catch(() => {}).then(async () => {
      let user;
      try { user = await currentUser(); }
      catch (error) { throw withContext(error, { step: 'get authenticated user for user_data sync', project: PROJECT_HOST }); }
      if (!user?.id) return false;
      let remote;
      try { remote = await pull(); }
      catch (error) { throw withContext(error, { step: 'read public.user_data before sync', project: PROJECT_HOST, userId: user.id }); }
      if (remote) merge(remote);
      const { error } = await client.from('user_data').upsert({ user_id: user.id, data: Store.read(), updated_at: new Date().toISOString() });
      if (error) throw withContext(error, { step: 'upsert public.user_data', project: PROJECT_HOST, userId: user.id });
      return true;
    });
    return pushQueue;
  };
  const onAuth = callback => client?.auth.onAuthStateChange((_event, current) => callback(current));
  return { client, session, passwordLogin, passwordSignup, signOut, pull, push, sync, onAuth, uploadFile, fileUrl, merge, describeError, diagnostics: () => ({ project: PROJECT_HOST, bucket }) };
})();
