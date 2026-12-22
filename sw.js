const CACHE = 'lingualoop-v8';
const LOCAL = ['./', './index.html', './styles.css', './storage.js', './cloud.js', './parser.js', './generator.js', './plan-data.js', './vocab-data.js', './speaking.js', './app.js', './manifest.json'];
const OPTIONAL = ['./audio/word-list-01-study.mp3', './audio/word-list-01-dictation.mp3', 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2', 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js', 'https://unpkg.com/mammoth@1.8.0/mammoth.browser.min.js'];
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll(LOCAL);
  await Promise.allSettled(OPTIONAL.map(url => cache.add(url)));
  await self.skipWaiting();
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  await Promise.all((await caches.keys()).filter(key => key.startsWith('lingualoop-') && key !== CACHE).map(key => caches.delete(key)));
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin.includes('supabase.co')) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (event.request.mode === 'navigate') {
      try { return await fetch(event.request); } catch { return (await cache.match('./index.html')) || Response.error(); }
    }
    const cached = await cache.match(event.request);
    if (cached) return cached;
    const response = await fetch(event.request);
    if (response.ok || response.type === 'opaque') await cache.put(event.request, response.clone());
    return response;
  })());
});
