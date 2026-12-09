// Apogee's service worker: makes the installed app open offline and update itself.
// The build id and file list below are filled in at build time (vite.config.ts), so every deploy is a new worker.
const BUILD = '__BUILD__';
const SHELL = __SHELL__;
const APP = 'apogee-app-' + BUILD, DATA = 'apogee-data';

self.addEventListener('install', e => {
  // fetch the new app in the background, then take over as soon as it is ready
  e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('apogee-app-') && k !== APP).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  // the app's name and icons: always ask the network (past the browser's own cache), so installing never picks up an old icon
  if (/manifest\.webmanifest$|apogee-[a-z0-9-]+\.png$/.test(u.pathname)) {
    e.respondWith(fetch(new Request(r, { cache: 'no-cache' })).then(res => { if (res.ok) { const c = res.clone(); caches.open(APP).then(x => x.put(r, c)); } return res; })
      .catch(() => caches.match(r, { ignoreSearch: true, ignoreVary: true })));
    return;
  }
  // live data and the page itself: the network first, the last copy when offline
  if (u.pathname.includes('/data/') || u.pathname.includes('/cal/') || r.mode === 'navigate') {
    e.respondWith(fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(r.mode === 'navigate' ? APP : DATA).then(x => x.put(r.mode === 'navigate' ? './' : r, c)); } return res; })
      .catch(() => caches.match(r.mode === 'navigate' ? './' : r, { ignoreSearch: true, ignoreVary: true })));
    return;
  }
  // everything else is named by its content, so the cached copy is always right
  e.respondWith(caches.match(r, { ignoreSearch: true, ignoreVary: true }).then(hit => hit || fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(APP).then(x => x.put(r, c)); } return res; })));
});

self.addEventListener('message', e => { if (e.data === 'build?') e.source.postMessage({ build: BUILD }); });
