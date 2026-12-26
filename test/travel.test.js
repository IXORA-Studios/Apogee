// @vitest-environment happy-dom
// The planet on its way between the pages: where it stands, that it can be turned round half way without a jump, and that nothing is left behind.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { quat, mat, between, swing, facing, unit, ringPlace, under } from '../src/planet/places.js';
import { SKY } from '../src/planet/sky.js';
import { gateView, discOf, levelOf, BALL } from '../src/explore/halls/view.js';
import { Travel } from '../src/planet/travel.js';

const near = (a, b, e = 1e-4) => { expect(a.length).toBe(b.length); a.forEach((x, i) => expect(Math.abs(x - b[i])).toBeLessThan(e)); }, len = v => Math.hypot(...v);
const seen = (m, P) => [0, 1, 2].map(j => m[j * 3] * P[0] + m[j * 3 + 1] * P[1] + m[j * 3 + 2] * P[2]);   // where a place on the Earth shows: across, up, toward you

describe('the numbers behind the planet', () => {
  it('brings a launch site to its place on the disc, north up', () => {
    for (const [la, lo] of [[28.6, -80.6], [40.9, 100.3], [-39.3, 177.9], [62.9, 40.6]]) { const n = seen(facing(unit(la, lo), -.3, .8), unit(la, lo)); expect(n[0]).toBeCloseTo(-.3, 5); expect(n[1]).toBeCloseTo(.8, 5); expect(n[2]).toBeGreaterThan(0); }
  });
  it('knows every turn as a quaternion and back', () => { for (const [la, lo, x, y] of [[0, 0, 0, 0], [28, -80, -.3, .8], [-60, 170, .02, .93], [80, -179, 0, .1], [-5, 90, .4, -.6]]) { const m = facing(unit(la, lo), x, y); near([...mat(quat(m))], [...m]); } });
  it('turns the short way, settles, and can be sent elsewhere at any moment', () => {
    const A = quat(facing(unit(40, 100), 0, .9)), B = quat(facing(unit(20, -60), 0, 0)), s = { q: [...A], w: [0, 0, 0] }, k = (Math.PI * 2 / 1.5) ** 2, c = 4 * Math.PI / 1.5; expect(len(between(A, B))).toBeLessThanOrEqual(Math.PI + 1e-6);
    for (let i = 0; i < 100; i++) swing(s, B, k, c, .004); const q = [...s.q], w = len(s.w); swing(s, A, k, c, .004); expect(len(between(q, s.q))).toBeLessThan(w * .0045 + 1e-4); expect(Math.abs(len(s.w) - w)).toBeLessThan(.4);   // sent back: it goes on from where it is, as fast as it was
    for (let i = 0; i < 900; i++) swing(s, A, k, c, .004); expect(len(between(s.q, A))).toBeLessThan(1e-3); expect(len(s.q)).toBeCloseTo(1, 6);
  });
  it('stands high behind the ring, and below the window on a page without a planet', () => {
    for (const [W, H] of [[390, 844], [768, 1024], [1280, 800], [2536, 1427]]) { const a = ringPlace(W, H), b = ringPlace(W, H, 1), u = under(W, H); expect(a.cy - a.r).toBeGreaterThan(H * .25); expect(a.cy - a.r).toBeLessThan(H * .5); expect(b.r).toBeGreaterThan(a.r); expect(u.cy - u.r).toBeGreaterThan(H); }
  });
  it('is the great disc behind the gates, above the water at every size', () => {
    for (const [W, H] of [[390, 844], [768, 1024], [1280, 800], [2536, 1427]]) { const cam = gateView(W, H), d = discOf(cam, BALL), l = levelOf(cam, H); expect(d.cy - d.r).toBeGreaterThan(H * .3); expect(d.cy - d.r).toBeLessThan(l * H); expect(d.r).toBeGreaterThan(Math.min(W, H) * .3); }
  });
  it('is one shader for the ring and for the way: the ring’s knows nothing of the other pages', () => { expect(SKY(false)).not.toContain('#define WAY'); expect(SKY(true)).toContain('#define WAY\n'); expect(SKY(false).replace('#version', '')).toBe(SKY(true).replace('#define WAY\n', '').replace('#version', '')); });
});

// ---- the app as the way sees it: a root, a body with a page in it, and where that page has its planet
let T, app, q, now, drawn, anims; const place = { now: { cx: 400, cy: 2400, r: 1700, seen: true, floor: 800 }, orbit: { cx: 420, cy: 430, r: 300 } }, turnOf = (la, lo) => [...facing(unit(la, lo), 0, .2)];
const page = { now: '<section class="hero"><div class="hfield"></div><div class="hblk">Next</div><div class="edge"><canvas></canvas></div></section><section class="side nside"><div class="nslice"></div><div class="ntile"></div></section>', orbit: '<section class="ostage"><canvas class="oglobe"></canvas><canvas class="oover"></canvas><div class="okeys"></div></section><section class="side oside"></section>', launches: '<div class="lwrap lring"><div class="rstage"><div class="xr"><div class="r-say"></div></div></div></div>', list: '<div class="lwrap"><div class="lmain"></div></div>' };
const go = (from, to, html = page[to]) => { T.before(from, to); const b = app.bodyEl; for (const e of [...b.children]) e.remove(); if (from === 'launches' && app.ring) { const r = app.ring; r.left = T.leave('launches', () => { r.gone = (r.gone || 0) + 1; }); } b.innerHTML = html; if (to === 'launches' && app.ring) T.scene('launches', app.ring.api); T.after(to); };
const run = s => { for (let i = 0; i < s * 60; i++) { now += 1000 / 60; vi.advanceTimersByTime(1000 / 60); const l = q; q = []; l.forEach(f => f(now)); } };
beforeEach(() => {
  vi.useFakeTimers(); now = 0; q = []; drawn = []; anims = []; vi.stubGlobal('requestAnimationFrame', f => q.push(f)); vi.stubGlobal('cancelAnimationFrame', () => { q = []; });
  Element.prototype.animate = function () { const a = { el: this, currentTime: 0, pause() {}, cancel() { a.off = true; } }; anims.push(a); return a; }; Element.prototype.getClientRects = () => [1]; Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1280, height: 800, right: 1280, bottom: 800 }); Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1280 });
  document.body.innerHTML = `<div id="app"><div class="ap"><header></header><div class="xcontent"><div class="body" style="position:absolute">${page.now}</div></div></div></div>`;
  app = { rootEl: document.querySelector('.ap'), bodyEl: document.querySelector('.body'), state: {}, motionOn: () => true, lp: { lat: 28, lon: -80 }, limbPlace: () => ({ ...place.now, turn: turnOf(28, -80), pin: unit(28, -80) }), globePlace: () => ({ ...place.orbit, turn: turnOf(10, 60) }), gMode: () => 'ixora', here: [], planetHere: p => app.here.push(p) };
  T = new Travel(); T.app = app; T.box = document.createElement('div'); T.box.append(document.createElement('i'), document.createElement('canvas')); document.body.prepend(T.box); T.sky = { ready: () => true, size() {}, draw: f => drawn.push(f) };
});
afterEach(() => { T.finish(); vi.useRealTimers(); vi.unstubAllGlobals(); delete Element.prototype.animate; });
const tops = () => drawn.map(f => f.planet[1] - f.planet[2]);

describe('from one page to the next', () => {
  it('starts exactly where the old page had it, ends exactly where the new one wants it, and cleans up', () => {
    go('now', 'orbit'); expect(T.on).toBe(true); near(drawn[0].planet.slice(0, 3), [400, 2400, 1700], .001); expect(app.rootEl.classList.contains('on-way')).toBe(true); expect(T.box.querySelectorAll('.ghost .hblk').length).toBe(1);
    run(2.2); expect(app.here).toEqual(['orbit']); T.drawn('orbit'); run(1.2); expect(T.on).toBe(false); near(drawn.at(-1).planet.slice(0, 3), [420, 430, 300], .3); expect(T.box.querySelectorAll('.ghost').length).toBe(0); expect(app.rootEl.classList.contains('on-way')).toBe(false); expect(anims.every(a => a.off)).toBe(true); expect(q.length).toBe(0);
  });
  it('lets the page begin its own work only when the planet is there, once', () => {
    go('now', 'orbit'); expect(T.busy('orbit')).toBe(true); expect(T.busy('now')).toBe(false); T.drawn('orbit'); run(.6); expect(T.busy('orbit')).toBe(true); expect(app.here).toEqual([]); run(1.6); expect(T.busy('orbit')).toBe(false); expect(app.here).toEqual(['orbit']); expect(T.on).toBe(true);
  });
  it('turns round half way without a jump', () => {
    go('now', 'orbit'); run(.5); const a = drawn.at(-1).planet, i = drawn.length; go('orbit', 'now'); const b = drawn[i].planet; near(b.slice(0, 3), a.slice(0, 3), 1e-6); run(.1); const v = drawn.slice(i - 3).map(f => f.planet[1]); for (let j = 1; j < v.length; j++) expect(Math.abs(v[j] - v[j - 1])).toBeLessThan(60);
    run(2.4); T.drawn('now'); run(1.2); expect(T.on).toBe(false); near(drawn.at(-1).planet.slice(0, 3), [400, 2400, 1700], .5); expect(T.box.querySelectorAll('.ghost').length).toBe(0);
  });
  it('goes down under the window on a page without a planet, and comes up from there again', () => {
    go('now', 'launches', page.list); run(3.4); expect(T.on).toBe(false); expect(tops().at(-1)).toBeGreaterThan(800); const n = drawn.length; go('launches', 'orbit'); expect(tops()[n]).toBeGreaterThan(800); run(1.8); expect(tops().at(-1)).toBeLessThan(200);
  });
  it('gives a thing its own layer only while it moves, so words glide and stand sharp', () => { go('now', 'orbit'); const side = app.bodyEl.querySelector('.oside'), left = T.box.querySelector('.hblk'); expect(side.style.willChange).toBe(''); run(.2); expect(left.style.willChange).toBe('transform,opacity'); run(.6); expect(side.style.willChange).toBe('transform,opacity'); run(1.1); expect(side.style.willChange).toBe(''); expect(T.on).toBe(true); T.drawn('orbit'); run(1.2); expect(side.style.willChange).toBe(''); });
  it('goes on when the page never says that its own planet is there', () => { go('now', 'orbit'); run(9); expect(T.on).toBe(false); });
  it('changes the page at once when things should not move, or without a graphics chip', () => { app.motionOn = () => false; go('now', 'orbit'); expect(T.on).toBe(false); expect(drawn.length).toBe(0); app.motionOn = () => true; T.sky = null; go('orbit', 'now'); expect(T.on).toBe(false); expect(app.bodyEl.querySelector('.hblk')).not.toBe(null); });
  it('stops when the window changes its size, and the page draws its own at once', () => { go('now', 'orbit'); run(.4); T.stop(); expect(T.on).toBe(false); expect(app.here).toEqual(['orbit']); expect(T.box.querySelectorAll('.ghost').length).toBe(0); });
  it('never lets a mistake on the way keep the page away', () => { const err = vi.spyOn(console, 'error').mockImplementation(() => {}); app.globePlace = () => { throw new Error('no'); }; go('now', 'orbit'); expect(T.on).toBe(false); expect(app.rootEl.classList.contains('on-way')).toBe(false); expect(app.bodyEl.querySelector('.oglobe')).not.toBe(null); expect(err).toHaveBeenCalled(); err.mockRestore(); });
  it('does not lose the planet when a launch site has no coordinates', () => { app.limbPlace = () => ({ ...place.now, turn: Array(9).fill(NaN), pin: [NaN, NaN, NaN] }); go('now', 'orbit'); run(.5); expect([...drawn.at(-1).turn, ...drawn.at(-1).planet].every(Number.isFinite)).toBe(true); });
});

describe('a replay that begins while the planet is on its way', () => {
  const shown = () => { const e = app.bodyEl.querySelector('.oglobe'), o = (e.style.transformOrigin || '0px 0px').split(' ').map(parseFloat), m = e.style.transform.match(/translate\((.+)px,(.+)px\) scale\((.+)\)/), [x, y, k] = m ? m.slice(1).map(Number) : [0, 0, 1]; return [o[0] + (app.gC[0] - o[0]) * k + x, o[1] + (app.gC[1] - o[1]) * k + y, app.gR * k]; };   // where the globe's own picture is on the screen
  it('keeps the planet to be seen when the app writes its classes anew', () => { go('now', 'orbit'); run(.5); app.rootEl.className = 'ap rpm'; run(.05); expect(app.rootEl.classList.contains('on-way')).toBe(true); run(8); expect(T.on).toBe(false); expect(app.rootEl.className).toBe('ap rpm'); });
  it('never slides the globe away while it zooms and follows the flight, and is done although it goes on moving', () => {
    let g = { cx: 420, cy: 430, r: 300 }, lon = 60; app.gv = { lon, lat: 10, zoom: 1 }; app.gC = [g.cx, g.cy]; app.gR = g.r; app.globePlace = () => ({ ...g, turn: turnOf(10, lon) });
    go('now', 'orbit'); run(2.2); T.drawn('orbit'); let off = 0, t = 0;
    for (; T.on && t < 6; t += 1 / 60) { lon += .05; const z = Math.min(1.9, 1 + t * 1.5); g = { cx: 420 + Math.min(1, t) * 60, cy: 430, r: 300 * z }; Object.assign(app.gv, { lon, zoom: z }); app.gC = [g.cx, g.cy]; app.gR = g.r; run(1 / 60); const s = shown(); off = Math.max(off, Math.abs(s[0] - g.cx), Math.abs(s[1] - g.cy), Math.abs(s[2] - g.r)); }
    expect(off).toBeLessThan(5); expect(t).toBeLessThan(2.5); expect(app.bodyEl.querySelector('.oglobe').style.transform).toBe('');
  });
});

describe('the globe in its Earth skin', () => {
  const earth = real => { app.gMode = () => 'earth'; T.sky.real = real; };
  it('is Earth on the way there and stays Earth on the way out, without a jump', () => {
    earth(true); go('now', 'orbit'); expect(drawn[0].real).toBe(0); run(.6); expect(drawn.at(-1).real).toBeGreaterThan(.5); run(1.8); expect(drawn.at(-1).real).toBeGreaterThan(.99); T.drawn('orbit'); run(1.2); expect(T.on).toBe(false);
    const i = drawn.length; go('orbit', 'now'); expect(drawn[i].real).toBe(1); run(1.6); expect(drawn.at(-1).real).toBeLessThan(.02); const v = drawn.map(f => f.real); for (let j = i + 1; j < v.length; j++) expect(Math.abs(v[j] - v[j - 1])).toBeLessThan(.08);
  });
  it('turns into Earth on the way when its pictures come late', () => { earth(false); go('now', 'orbit'); run(.5); expect(drawn.at(-1).real).toBe(0); T.sky.real = true; run(.1); const a = drawn.at(-1).real; expect(a).toBeGreaterThan(0); expect(a).toBeLessThan(.5); run(1.6); expect(drawn.at(-1).real).toBeGreaterThan(.98); });
  it('is out of sight until it has been drawn, and only the Earth skin needs its pictures', () => {
    const asked = []; T.sky.earth = on => asked.push(on); T.skin('earth'); T.skin('ixora'); expect(asked).toEqual([true, false]);
    expect(T.hidden('orbit')).toBe(false); go('now', 'orbit'); expect(T.hidden('orbit')).toBe(true); expect(T.hidden('now')).toBe(false); run(2.2); T.drawn('orbit'); expect(T.hidden('orbit')).toBe(false);
  });
  it('keeps its edge below the globe’s own while the two change over', () => { go('now', 'orbit'); run(2.2); expect(drawn.at(-1).tuck).toBe(0); T.drawn('orbit'); run(1.2); expect(drawn.at(-1).tuck).toBeCloseTo(2, 1); });
});

describe('a page that draws itself, in step with the planet', () => {
  const ring = (ready = true) => { const r = { passes: [], ready }; r.api = { ready: () => r.ready, planet: () => ({ cx: 650, cy: 1290, r: 1000, turn: turnOf(28, -80), pin: unit(28, -80) }), pass: v => r.passes.push(v && v.p) }; return r; };
  it('rises with the planet, then draws it itself before this one goes', () => { app.ring = ring(); go('now', 'launches'); expect(app.ring.passes[0]).toBe(0); run(1); expect(app.ring.passes.at(-1)).toBeGreaterThan(.8); expect(T.on).toBe(true); run(2.5); expect(app.ring.passes).toContain(null); expect(T.on).toBe(false); });
  it('waits for a page that is still being fetched, with the planet already in its place', () => { app.ring = ring(false); go('now', 'launches'); run(3); expect(T.on).toBe(true); expect(Math.max(...app.ring.passes)).toBe(0); near(drawn.at(-1).planet.slice(0, 2), [650, 1290], .5); const n = drawn.length; run(1); expect(drawn.length).toBe(n); app.ring.ready = true; run(3); expect(T.on).toBe(false); expect(Math.max(...app.ring.passes)).toBeGreaterThan(.99); });
  it('goes on until it has sunk, and is let go once', () => { app.ring = ring(); app.bodyEl.innerHTML = page.launches; T.scene('launches', app.ring.api); go('launches', 'now'); expect(app.ring.left).toBe(true); expect(app.ring.gone).toBe(undefined); run(.3); expect(app.ring.passes.at(-1)).toBeLessThan(.6); run(2.4); expect(app.ring.gone).toBe(1); });
  it('keeps what you come back to half way', () => { app.ring = ring(); app.bodyEl.innerHTML = page.launches; T.scene('launches', app.ring.api); go('launches', 'now'); run(.3); const p = app.ring.passes.at(-1); go('now', 'launches'); expect(app.ring.passes.at(-1)).toBeCloseTo(p, 1); run(3); expect(app.ring.gone).toBe(undefined); expect(T.on).toBe(false); });
  it('keeps the mark of the launch site on the planet when both pages have the same one', () => { app.ring = ring(); go('now', 'launches'); run(2.5); expect(drawn.every(f => f.pin[2] > .9)).toBe(true); });
  it('is no scene of ours when you leave it without going to another page', () => { app.ring = ring(); T.scene('launches', app.ring.api); expect(T.leave('launches', () => { app.ring.gone = 1; })).toBe(false); expect(app.ring.gone).toBe(undefined); });
});
