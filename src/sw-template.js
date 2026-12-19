// Apogee's service worker: makes the installed app open offline and update itself.
// The build id and file list below are filled in at build time (vite.config.ts), so every deploy is a new worker.
const BUILD = '__BUILD__';
const SHELL = __SHELL__;
const VERS = __VERS__;
const APP = 'apogee-app-' + BUILD, DATA = 'apogee-data';
const SCOPE = new URL('./', self.location).href;
// a file is stored under its name and its content hash, so the next worker can tell an unchanged copy from a changed one
const keyOf = url => { const f = url.startsWith(SCOPE) ? url.slice(SCOPE.length).split('?')[0] : null; return f && VERS[f] ? SCOPE + f + '?v=' + VERS[f] : null; };

self.addEventListener('install', e => {
  // fetch the new app in the background, then take over as soon as it is ready. Files that did not change since the last
  // version (the Earth imagery, the sounds, the fonts) are copied from the old cache, not downloaded again
  e.waitUntil((async () => {
    const c = await caches.open(APP), olds = await Promise.all((await caches.keys()).filter(k => k.startsWith('apogee-app-') && k !== APP).map(k => caches.open(k)));
    const keep = async key => { for (const o of olds) { const hit = await o.match(key); if (hit) { await c.put(key, hit); return true; } } return false; };
    await Promise.all(SHELL.map(async u => {
      const abs = new URL(u, SCOPE).href, key = keyOf(abs);
      if (key && await keep(key)) return;
      const res = await fetch(new Request(abs, { cache: 'reload' })); if (!res.ok) throw new Error('shell ' + u + ' ' + res.status);
      await c.put(key || abs, res);
    }));
    // files fetched on first use (launch audio, the 3D model, Earth imagery) come along too when they are unchanged
    await Promise.all(Object.keys(VERS).filter(f => !SHELL.includes(f)).map(f => keep(SCOPE + f + '?v=' + VERS[f])));
    await self.skipWaiting();
  })());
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
  // a file asked for by a newer version than this worker knows (the page came from a new deploy first): the network, never an old copy
  { const f = u.href.startsWith(SCOPE) ? u.href.slice(SCOPE.length).split('?')[0] : null, v = u.searchParams.get('v');
    if (f && v && VERS[f] && v !== VERS[f]) { e.respondWith(fetch(r)); return; } }
  // everything else is named by its content, so the cached copy is always right
  e.respondWith(caches.match(r, { ignoreSearch: true, ignoreVary: true }).then(hit => hit || fetch(r).then(res => { if (res.ok && res.status === 200) { const c = res.clone(); caches.open(APP).then(x => x.put(keyOf(r.url) || r, c)); } return res; })));
});

self.addEventListener('message', e => { if (e.data === 'build?') e.source.postMessage({ build: BUILD }); });
