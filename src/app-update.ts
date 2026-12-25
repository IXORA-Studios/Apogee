// Installed or not, Apogee keeps itself current: it checks for a new deploy when it opens, every
// 30 minutes, and whenever the connection comes back. A new version downloads in the background
// and swaps in the next time the window is hidden or left idle, so nothing jumps mid-use.
let waitingReload = false, lastInput = Date.now();

export function startUpdates() {
  if (!('serviceWorker' in navigator) || location.hostname === 'localhost') return;
  navigator.serviceWorker.register('sw.js', { scope: './' }).then(reg => {
    const check = () => { if (navigator.onLine) reg.update().catch(() => {}); };
    setInterval(check, 30 * 60e3);
    addEventListener('online', check);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  }).catch(() => {});
  let had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had) { had = true; return; }  // first install: nothing to swap
    waitingReload = true; maybeReload();
  });
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(ev => addEventListener(ev, () => { lastInput = Date.now(); }, { passive: true }));
  document.addEventListener('visibilitychange', maybeReload);
  setInterval(maybeReload, 15e3);
}

function maybeReload() {
  if (!waitingReload) return;
  const idle = Date.now() - lastInput > 90e3, busy = !!document.fullscreenElement || document.querySelector('.ap.sky, .ap.ambient');
  if (document.visibilityState === 'hidden' || (idle && !busy)) { try { sessionStorage.setItem('apogee.quiet', '1'); } catch { /* fine */ } location.reload(); }   // nobody asked for this reload: no start animation
}

// "Install Apogee": the browser's own install, offered when it is possible
let deferred: any = null;
const listeners = new Set<() => void>();
export const canInstall = () => !!deferred;
export const onInstallable = (fn: () => void) => { listeners.add(fn); return () => listeners.delete(fn); };
addEventListener('beforeinstallprompt', (e: Event) => { e.preventDefault(); deferred = e; listeners.forEach(f => f()); });
addEventListener('appinstalled', () => { deferred = null; listeners.forEach(f => f()); });
export async function install() {
  if (!deferred) return false;
  deferred.prompt(); const r = await deferred.userChoice; deferred = null; listeners.forEach(f => f());
  return r && r.outcome === 'accepted';
}
export const isInstalled = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches || (navigator as any).standalone === true;

// the build id, for About (fetched once, when About first opens)
let build = '', buildAsked = false;
export function appBuild(): string {
  if (!buildAsked) {
    buildAsked = true;
    fetch('version.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).then(d => { if (d && d.build) { build = String(d.build) + (d.at ? ' · ' + new Date(d.at).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : ''); listeners.forEach(f => f()); } }).catch(() => {});
  }
  return build;
}
