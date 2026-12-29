/* Guarda a app para abrir sem internet. A previsão é guardada pelo app.js. */
const CACHE = 'tempo-v3';
const FICHEIROS = ['./', 'app.css', 'config.js', 'cena.js', 'app.js', 'manifest.webmanifest', 'tipos/jersey-15.woff2', 'icones/180.png', 'icones/192.png', 'icones/512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHEIROS.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('tempo-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.endsWith('.apk')) return;
  const chave = e.request.mode === 'navigate' ? './' : e.request;
  // rede primeiro (versões novas chegam logo); se falhar ou demorar, a cópia guardada
  e.respondWith((async () => {
    const c = await caches.open(CACHE), guardado = await c.match(chave, { ignoreSearch: true });
    const rede = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) c.put(chave, r.clone()); return r; });
    if (!guardado) return rede;
    return Promise.race([rede.catch(() => guardado), new Promise(r => setTimeout(() => r(guardado), 2500))]);
  })());
});
