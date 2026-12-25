// How Apogee starts. index.html paints a closed bud on slate before anything else has loaded, so nothing of the app can flash.
// Light travels towards it while the app loads behind it and is drawn once (plain CSS, so it never stops); then the light shoots into the bud, the flower opens, its light runs on into the lit
// seam under the current page's tab, and the app comes out of the haze from there. If the app needs longer, the flower stays
// awake until it is ready. ?boot=0 leaves all of it out.
import { open } from './opened.js';
import { flower, mix, CORE } from './flower.js';
import { drawMark, springs } from './Loader.js';

const box = document.getElementById('boot'), q = new URLSearchParams(location.search), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ss = (x, a, b) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, frame = () => new Promise(r => { requestAnimationFrame(r); }), wait = ms => new Promise(r => { setTimeout(r, ms); });
let quiet = q.get('boot') === '0'; try { quiet ||= !!sessionStorage.getItem('apogee.quiet'); sessionStorage.removeItem('apogee.quiet'); } catch { /* fine */ }
const MAX = 9000, FLAT_AFTER = 2600;   // ms: longest the start may wait for the data, and for the 3D flower once the app is there

function finish() { box?.remove(); document.documentElement.classList.remove('booting'); open(); }
const bar = c => document.querySelector('meta[name="theme-color"]')?.setAttribute('content', c);
/** the app is on the screen and has its first data, and the page in front has its picture */
async function appReady(app) { const t = performance.now(); await Promise.race([app.ready, wait(MAX)]); while (performance.now() - t < MAX && document.querySelector('#app .ix-load,#app .xh:not(.ready),#app .xr:not(.ready)')) await wait(60); }

/** where the lit seam is: under the current tab, over it on a phone, beside it on a tablet's rail */
function seam() {
  const b = [...document.querySelectorAll('#app [aria-current="page"]')].map(e => e.getBoundingClientRect()).find(r => r.width > 0 && r.height > 0), W = innerWidth, H = innerHeight; if (!b) return { x: W / 2, y: 58, w: W * .4, rail: false };
  const x = b.left + b.width / 2; if (b.top > H * .6) return { x, y: b.top - 2, w: Math.min(210, W * .55), rail: false }; if (b.left < 40 && b.bottom > 140 || b.top > 90) return { x: b.right + 6, y: b.top + b.height / 2, w: 220, rail: true }; return { x, y: b.bottom + 5, w: 420, rail: false };
}

function handoff(stop) {
  const c = seam(), W = innerWidth, H = innerHeight, top = document.createElement('div'); top.id = 'boot-light'; top.innerHTML = '<i></i><b></b>'; document.body.append(top); const [bead, line] = /** @type {any} */ (top.children);
  const x0 = W / 2, y0 = H / 2, dx = c.x - x0, dy = c.y - y0, L = Math.hypot(dx, dy), R = Math.hypot(Math.max(c.x, W - c.x), Math.max(c.y, H - c.y)), t0 = performance.now(), dark = document.documentElement.classList.contains('bdk'); box.style.pointerEvents = 'none';
  return new Promise(ok => { let set = false; const tick = now => {
    const s = (now - t0) / 950, A = ss(s, 0, .30) ** 1.5, B = ss(s, .10, .36) ** 1.5, p = ss(s, .30, 1), a = p * R * 1.45 - R * .4, w = ss(s, .28, .62) * c.w;
    bead.style.cssText = `height:${Math.max(0, (A - B) * L)}px;opacity:${s > 0 && B < 1 ? 1 : 0};transform:translate(${x0 + dx * B - 1.5}px,${y0 + dy * B}px) rotate(${Math.atan2(dy, dx) - Math.PI / 2}rad)`;
    line.style.cssText = `width:${w}px;opacity:${ss(s, .27, .31) * (1 - ss(s, .62, 1))};transform:translate(${c.x}px,${c.y}px)${c.rail ? ' rotate(90deg)' : ''} translate(-50%,-50%)`;
    if (p > 0) { if (!set) { set = true; stop?.(); bar(dark ? '#141617' : '#ece9e2'); } const g = `radial-gradient(circle at ${c.x}px ${c.y}px,transparent ${Math.max(0, a)}px,#000 ${Math.max(1, a + R * .4)}px)`; box.style.maskImage = g; box.style.webkitMaskImage = g; }
    if (s < 1) requestAnimationFrame(tick); else { top.remove(); ok(undefined); } }; requestAnimationFrame(tick); });
}

/** S2, the flat mark: for devices without WebGL 2, or where the 3D flower isn't ready in time */
async function flat(ready) {
  box.classList.add('flat', 'woke'); const svg = box.querySelector('svg'), K = springs(); let s = 0, last = performance.now(), on = true, done = false; svg.style.opacity = '1';
  const tick = now => { if (!on) return; const dt = Math.min(.05, (now - last) / 1000); last = now; s += dt; const k = K.step(dt, s - .15); drawMark(svg, K.at(-2.35 - 3.6 * (1 - ss(s, .1, 1.05)) + (s > 1.05 && !done ? .5 * Math.sin((s - 1.05) * 1.6) : 0)), mix(CORE.slats, CORE.flower, k)); requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  await Promise.all([ready, wait(1150)]); done = true; await handoff(() => { on = false; });
}

async function start() {
  let stage = null, life = null; const dark = document.documentElement.classList.contains('bdk');
  const bloom = calm ? Promise.resolve(null) : import('./spear.js').then(({ Stage }) => new Promise(ok => {
    const cv = box.querySelector('canvas'), W = box.clientWidth, H = box.clientHeight, low = Math.min(W, H) < 700 || (/** @type {any} */ (navigator).deviceMemory || 8) <= 4;
    stage = new Stage(cv, { form: 'spear', seed: 1234, lit: 1, W, H, low, slate: 1024, manual: true, cap: low ? 1.5e6 : 2.6e6, views: [{ x: 0, y: 0, w: W, h: H, half: H > W ? 250 : 215, dark: dark ? 1 : 0 }], ready: l => { l.kind = 'short'; l.zoom = .8; performance.mark('start:flower'); ok(l); }, fail: () => ok(null) });
  })).catch(() => null);
  await frame(); const app = await import('../main'); performance.mark('start:app'); await frame(); await frame();   // the app is drawn while the bud still stands, so the wake runs undisturbed
  const ready = appReady(app); let skip = false; const hurry = () => { skip = true; }; addEventListener('pointerdown', hurry, { once: true }); addEventListener('keydown', hurry, { once: true });
  if (calm) { await ready; box.classList.add('fade'); await wait(260); return finish(); }
  life = await Promise.race([bloom, wait(FLAT_AFTER).then(() => null)]);
  if (!life) { if (stage) { try { stage.stop(); } catch { /* fine */ } } await flat(ready); return finish(); }
  performance.mark('start:wake'); life.play('short');
  { // the flower's own ray goes on from where the travelling one has got to
    const r = box.querySelector('.ray').getBoundingClientRect(), W = box.clientWidth, H = box.clientHeight, unit = Math.min(W, H) / 2 / ((H > W ? 250 : 215) * .8), u = Math.max(30, Math.min(390, (r.top - H / 2) / unit)); life.edge = u; life.by = -u; box.classList.add('woke'); }
  let there = false; ready.then(() => { there = true; }); const t = performance.now();
  while (!(there && (skip && life.t > .7 || life.t > 1.3 || life.mode === 'awake' || performance.now() - t > 6000))) await frame();
  await handoff(() => { stage.frozen = true; }); finish(); try { stage.stop(); } catch { /* fine */ }
}
if (!box || quiet) { import('../main').then(({ ready }) => (box ? Promise.race([ready, wait(1500)]).then(() => { box.classList.add('fade'); return wait(200); }) : 0)).finally(finish); }
else start().catch(e => { console.error('Apogee start:', e); finish(); if (!document.getElementById('app')?.childElementCount) import('../main').catch(() => {}); });
