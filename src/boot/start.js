// How Apogee starts. index.html paints a closed bud on slate before anything else has loaded, so nothing of the app can flash.
// Light travels towards it while the app loads behind it and is drawn once (plain CSS, so it never stops); then the light shoots
// into the bud, the flower opens, its light runs on into the lit seam under the current page's tab, and the app comes out of the
// haze from there. If the app needs longer, the light round the open flower keeps beating. ?boot=0 leaves all of it out.
// The flower is a short film (public/start, made by scripts/start-film), not live 3D: getting the 3D ready froze the whole
// screen for a second or more. Where a film can't play by itself (a phone saving power), the flat mark opens instead.
import { open } from './opened.js';
import { flower, mix, CORE } from './flower.js';
import { drawMark, springs } from './Loader.js';

const box = document.getElementById('boot'), q = new URLSearchParams(location.search), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ss = (x, a, b) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, frame = () => new Promise(r => { requestAnimationFrame(r); }), wait = ms => new Promise(r => { setTimeout(r, ms); });
let quiet = q.get('boot') === '0'; try { quiet ||= !!sessionStorage.getItem('apogee.quiet'); sessionStorage.removeItem('apogee.quiet'); } catch { /* fine */ }
const MAX = 9000, FLAT_AFTER = 1500;   // ms: longest the start may wait for the data, and for the film once the app is there

function finish() { box?.remove(); document.documentElement.classList.remove('booting'); open(); }
const bar = c => document.querySelector('meta[name="theme-color"]')?.setAttribute('content', c);
/** the app is on the screen and has its first data, and the page in front has its picture */
async function appReady(app) { const t = performance.now(); await Promise.race([app.ready, wait(MAX)]); while (performance.now() - t < MAX && document.querySelector('#app .ix-load,#app .xh:not(.ready),#app .xr:not(.ready)')) await wait(60); }

/** where the lit seam is: under the current tab, over it on a phone, beside it on a tablet's rail */
function seam() {
  const b = [...document.querySelectorAll('#app [aria-current="page"]')].map(e => e.getBoundingClientRect()).find(r => r.width > 0 && r.height > 0), W = innerWidth, H = innerHeight; if (!b) return { x: W / 2, y: 58, w: W * .4, rail: false };
  const x = b.left + b.width / 2; if (b.top > H * .6) return { x, y: b.top - 2, w: Math.min(210, W * .55), rail: false }; if (b.left < 40 && b.bottom > 140 || b.top > 90) return { x: b.right + 6, y: b.top + b.height / 2, w: 220, rail: true }; return { x, y: b.bottom + 5, w: 420, rail: false };
}

/** half the width of the flower's square core on this screen: the light leaves at its edge, not from its middle */
const edge = (W, H) => (H > W ? .0335 * Math.max(W, H * .4615) : .0178 * Math.max(W * .625, H));

function handoff(stop) {
  const c = seam(), W = innerWidth, H = innerHeight, top = document.createElement('div'); top.id = 'boot-light'; top.innerHTML = '<i></i><b></b>'; document.body.append(top); const [bead, line] = /** @type {any} */ (top.children);
  const dx0 = c.x - W / 2, dy0 = c.y - H / 2, k = edge(W, H) / Math.max(1, Math.abs(dx0), Math.abs(dy0)), x0 = W / 2 + dx0 * k, y0 = H / 2 + dy0 * k, dx = c.x - x0, dy = c.y - y0, L = Math.hypot(dx, dy), R = Math.hypot(Math.max(c.x, W - c.x), Math.max(c.y, H - c.y)), t0 = performance.now(), dark = document.documentElement.classList.contains('bdk'); box.style.pointerEvents = 'none';
  return new Promise(ok => { let set = false; const tick = now => {
    const s = (now - t0) / 950, A = ss(s, 0, .30) ** 1.5, B = ss(s, .10, .36) ** 1.5, p = ss(s, .30, 1), a = p * R * 1.45 - R * .4, w = ss(s, .28, .62) * c.w;
    bead.style.cssText = `height:${Math.max(0, (A - B) * L)}px;opacity:${s > 0 && B < 1 ? 1 : 0};transform:translate(${x0 + dx * B - 1.5}px,${y0 + dy * B}px) rotate(${Math.atan2(dy, dx) - Math.PI / 2}rad)`;
    line.style.cssText = `width:${w}px;opacity:${ss(s, .27, .31) * (1 - ss(s, .62, 1))};transform:translate(${c.x}px,${c.y}px)${c.rail ? ' rotate(90deg)' : ''} translate(-50%,-50%)`;
    if (p > 0) { if (!set) { set = true; stop?.(); bar(dark ? '#141617' : '#ece9e2'); } const g = `radial-gradient(circle at ${c.x}px ${c.y}px,transparent ${Math.max(0, a)}px,#000 ${Math.max(1, a + R * .4)}px)`; box.style.maskImage = g; box.style.webkitMaskImage = g; }
    if (s < 1) requestAnimationFrame(tick); else { top.remove(); ok(undefined); } }; requestAnimationFrame(tick); });
}

/** S2, the flat mark: where the film can't play or isn't there in time */
async function flat(ready) {
  box.classList.add('flat', 'woke'); const svg = box.querySelector('svg'), K = springs(); let s = 0, last = performance.now(), on = true, done = false; svg.style.opacity = '1';
  const tick = now => { if (!on) return; const dt = Math.max(0, Math.min(.05, (now - last) / 1000)); last = now; s += dt; const k = K.step(dt, s - .15); drawMark(svg, K.at(-2.35 - 3.6 * (1 - ss(s, .1, 1.05)) + (s > 1.05 && !done ? .5 * Math.sin((s - 1.05) * 1.6) : 0)), mix(CORE.slats, CORE.flower, k)); requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  await Promise.all([ready, wait(1150)]); done = true; await handoff(() => { on = false; });
}

/** The film for this screen, fetched whole: Safari can't play one in pieces from the offline cache. HEVC where the device plays it (less than half the size), H.264 everywhere else. */
async function film() {
  const v = box.querySelector('video'), n = box.dataset.film; if (!n || /** @type {any} */ (navigator).connection?.saveData) return null; v.muted = true;
  for (const f of [...(v.canPlayType('video/mp4; codecs="hvc1.1.6.L153.B0"') === 'probably' ? [n + '.hevc.mp4'] : []), n + '.mp4']) {
    try { const r = await fetch(f); if (!r.ok) continue; const u = URL.createObjectURL(await r.blob()); v.src = u; v.load(); await new Promise((ok, no) => { v.oncanplaythrough = ok; v.onerror = no; }); performance.mark('start:film'); return v; } catch { /* the next one */ }
  }
  return null;
}

async function start() {
  const bloom = calm ? Promise.resolve(null) : film().catch(() => null);
  await frame(); const app = await import('../main'); performance.mark('start:app'); await frame(); await frame();   // the app is drawn while the light is still on its way, so the flower opens undisturbed
  const ready = appReady(app); let skip = false; const hurry = () => { skip = true; }; addEventListener('pointerdown', hurry, { once: true }); addEventListener('keydown', hurry, { once: true });
  if (calm) { await ready; box.classList.add('fade'); await wait(260); return finish(); }
  const v = await Promise.race([bloom, wait(FLAT_AFTER).then(() => null)]); let on = false;
  if (v) { performance.mark('start:wake'); box.classList.add('hit'); await wait(110); on = await Promise.race([v.play().then(() => true, () => false), wait(600).then(() => false)]); }
  if (!on) { await flat(ready); return finish(); }
  v.style.opacity = '1'; box.classList.add('woke'); let there = false; const t0 = performance.now(); ready.then(() => { there = true; });
  while (!(there && (v.currentTime > (skip ? .6 : 1.12) || v.ended || performance.now() - t0 > 3500)))   /* a film that gets stuck never holds back an app that is ready */ { if (v.ended) box.classList.add('wait'); await frame(); }
  await handoff(); finish(); URL.revokeObjectURL(v.src);
}
if (!box || quiet) { import('../main').then(({ ready }) => (box ? Promise.race([ready, wait(1500)]).then(() => { box.classList.add('fade'); return wait(200); }) : 0)).finally(finish); }
else start().catch(e => { console.error('Apogee start:', e); finish(); if (!document.getElementById('app')?.childElementCount) import('../main').catch(() => {}); });
