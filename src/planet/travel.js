// One planet for all four pages. While one page gives way to another, the planet goes from where the old page has it to where the new
// one wants it, and never cuts: a low horizon on Now, high behind the ring on Launches, a whole globe on In orbit, far off in the haze
// behind Explore's gates. What stands on the old page sinks in front of it, what stands on the new one rises. Everything is a spring
// that can be sent elsewhere at any moment, so a second tap half way turns the whole thing round without a jump.
// Below the app lies one layer with the planet in it (sky.js) and, over that, the page that is leaving: the real one, taken out of the
// app but still on the screen. Nothing is drawn while nothing moves, and the pages do their heavy work only once the planet has landed.
import { Sky, relief } from './sky.js';
import { cl, ss, quat, mat, between, swing, facing, unit, ringPlace, under } from './places.js';
import { gateView, discOf, BALL } from '../explore/halls/view.js';
import { opened } from '../boot/opened.js';

const TAU = Math.PI * 2, WAY = 1.5, COME = 1.45, GO = .95, OWN = .5, LET = .34, PATIENCE = 5000, SLOW = 4500, LATE = 8000;
const pace = (s, resp) => { s.k = (TAU / resp) ** 2; s.c = 2 * TAU / resp; return s; }, spring = (x, resp) => pace({ x, t: x, v: 0 }, resp);
const step = (s, h) => { s.v += (-s.k * (s.x - s.t) - s.c * s.v) * h; s.x += s.v * h; };
/** the Sun, as seen from the middle of the Earth */
const sunAt = t => { const d = new Date(t), day = (t - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5; return unit(23.44 * Math.sin(TAU * (284 + day) / 365), -((d.getUTCHours() + d.getUTCMinutes() / 60) - 12) * 15); };

// what each page is made of: what rises and sinks, and what is the page's own picture of the planet, which takes over when it has landed
const PARTS = {
  now: { rise: '.hero>:not(.hfield,.hdeco,.edge,svg),.hero>.fz,.nslice,.ntile', small: '.hero>:not(.hfield,.hdeco,.edge,svg),.hero>.fz,.side', fade: '.nfade', own: '.hero>.edge:not(.fz)', late: '.hfield,.hdeco' },
  launches: { rise: '.lmain,.lside,.r-say,.r-top>*,.r-bed', fade: '.r-tags' },
  orbit: { rise: '.oside', fade: '.ostage>:not(.oglobe,.oover)', own: '.oglobe,.oover' },
  explore: { rise: '.xwrap,.h-say,.h-ask,.h-way', fade: '.h-tags,.h-nx,.h-veil,.h-air' },
};
const STAGE = '.lring,.xstage,.ix-page';   // a page that will have a scene of its own, once it is there
/** a thing on a page and the part of the page's way in which it comes: scrubbed by hand, so it needs no clock and leaves nothing behind */
function item(el, from, to, y) { const a = el.animate([y ? { opacity: 0, transform: `translateY(${y}px)` } : { opacity: 0 }, {}], { duration: 1000, fill: 'both' }); a.pause(); a.currentTime = 0; const was = el.style.willChange; return { a, from, to, at: 0, own(on) { el.style.willChange = on ? 'transform,opacity' : was; }, end() { a.cancel(); el.style.willChange = was; } }; }
const put = (it, p) => { const e = ss(p, it.from, it.to); if (Math.abs(e - it.at) < 5e-4 && e !== 0 && e !== 1 || e === it.at) return; const moving = x => x > 0 && x < 1; if (moving(e) !== moving(it.at)) it.own(moving(e)); it.at = e; it.a.currentTime = e * 1000; };   // on its way a thing is a layer of its own, so words glide instead of going pixel by pixel; once there it is an ordinary part of the page again

export class Travel {
  constructor() { this.app = null; this.sky = null; this.on = false; this.parts = []; this.scenes = {}; this.raf = 0; this.end = 0; }

  /** the app says who it is; the planet is made ready once the start is over, while nothing else is going on */
  join(app) {
    this.app = app; opened.then(() => { const f = () => { try { this.make(); } catch { this.sky = null; } }; if (window.requestIdleCallback) requestIdleCallback(f, { timeout: 1500 }); else setTimeout(f, 400); });
    addEventListener('resize', this.stop = this.stop.bind(this));
  }
  leaveApp() { this.stop(); removeEventListener('resize', this.stop); this.box?.remove(); this.box = this.sky = this.app = null; }
  make() {
    if (this.box || !this.app?.rootEl) return; const box = document.createElement('div'), cv = document.createElement('canvas'), bed = document.createElement('div'); box.setAttribute('aria-hidden', 'true'); bed.className = 'lbed'; box.append(bed, cv); box.className = 'trv'; cv.width = cv.height = 1;
    const sky = new Sky(cv); this.box = box; const host = document.getElementById('app') || this.app.rootEl; host.before(box); relief().then(r => { if (this.box === box) { sky.relief(r); this.sky = sky; if (this.app?.gMode?.() === 'earth') sky.earth(true); } }).catch(() => { /* the pages change without it */ });
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); this.sky = null; this.stop(); box.remove(); this.box = null; setTimeout(() => { try { this.make(); } catch { /* fine */ } }, 3000); });
  }

  // ---- the scenes: Launches' ring and Explore's gates draw themselves, in step with the planet
  /** a page's scene is on the screen. @param {{ planet: () => any, ready: () => boolean, pass: (v: any) => void }} api */
  scene(page, api) { this.scenes[page] = api; for (const p of this.parts) if (p.page === page && !p.live) { p.scene = p.release = null; } const l = this.live; if (this.on && l && l.page === page) this.arm(l); }
  /** the scene's page is gone. True when the scene goes on until it has left the screen; release is called then */
  leave(page, release) { delete this.scenes[page]; const p = this.parts.find(x => x.page === page && x.out); if (!this.on || !p || !p.scene) return false; p.release = release; return true; }
  get live() { return this.parts.find(p => p.live); }
  /** may this page not begin anything heavy yet? The planet is still on its way to it */
  busy(page) { return this.on && (this.swap || (this.live?.page === page && !this.live.landed)); }
  /** which skin the globe wears: Earth needs its pictures here too, before you leave the page or come back to it */
  skin(m) { this.sky?.earth?.(m === 'earth'); }
  /** the page's own planet is not to be seen yet */
  hidden(page) { const l = this.live; return !!(this.on && l && l.page === page && !l.own.t); }
  /** the page's own planet is on the screen, in the same place */
  drawn(page) { const l = this.live; if (this.on && l && l.page === page && l.landed && !l.own.t) { l.own.t = 1; this.go(); } }

  // ---- a page gives way to another
  /** just before the old page goes: where its planet stands, and what is on it */
  before(from, to) {
    const a = this.app, root = a?.rootEl, body = a?.bodyEl; if (!root || !body || !this.sky || document.hidden || !a.motionOn() || root.matches('.ambient,.sky') || !root.animate || !root.clientWidth) return this.stop();
    try {
      if (!this.sky.ready()) return this.stop(); if (this.end) this.finish(); if (!this.on) this.begin(from); const l = this.live; if (!l) return this.stop();
      l.out = true; l.roots = [...body.children]; const c = body.parentElement, r = root.getBoundingClientRect(), b = c.getBoundingClientRect();
      l.shell = { cls: root.className, css: root.style.cssText, stage: root.hasAttribute('data-stage'), ccls: c.className, bcss: body.getAttribute('style') || '', x: b.left - r.left, y: b.top - r.top, w: b.width, h: b.height, scroll: [body, ...body.querySelectorAll('.sidein,.side,.hero,.lmain,.lside,.xwrap')].filter(e => e.scrollTop || e.scrollLeft).map(e => [e, e.scrollTop, e.scrollLeft]), body };
      this.swap = to;
    } catch (e) { this.fail(e); }
  }
  /** the new page is there: the old one goes on below it, and everything is sent on its way */
  after(to) {
    if (!this.swap) return; this.swap = null;
    try {
      const l = this.live, again = this.parts.find(p => p.page === to && !p.live); l.live = l.out = false; this.ghost(l); l.p.t = l.own.t = 0; pace(l.p, GO); pace(l.own, LET);
      const n = { page: to, live: true, p: spring(0, COME), own: spring(0, OWN), items: [], late: [], layers: [], scene: null, landed: false, out: false }; if (again) { n.p.x = again.p.x; n.p.v = again.p.v; this.drop(again); }
      this.parts.push(n); this.arm(n); this.aim(true); this.app.rootEl.classList.add('on-way'); this.last = 0; this.still = false; this.show(); this.go();
    } catch (e) { this.fail(e); }
  }
  begin(page) {
    const root = this.app.rootEl, r = root.getBoundingClientRect(), cs = getComputedStyle(root), box = this.box; this.W = r.width; this.H = r.height; this.dpr = Math.min(devicePixelRatio || 1, this.W < 620 ? 2.5 : 2);   // as sharp as the pages draw it themselves
    box.className = 'trv' + (root.classList.contains('dk') ? ' dk' : ''); Object.assign(box.style, { display: 'block', top: r.top + scrollY + 'px', height: r.height + 'px', background: cs.backgroundColor }); this.sky.size(Math.round(this.W * this.dpr), Math.round(this.H * this.dpr));
    this.on = true; this.dk = root.classList.contains('dk'); this.sun = sunAt(Date.now()); this.pin = null; const p = { page, live: true, p: spring(1, GO), own: spring(1, OWN), items: [], late: [], layers: [], scene: null, landed: true, out: false }; this.parts = [p]; this.arm(p);
    const g = this.where(page); this.S = { cx: spring(g.cx, WAY), cy: spring(g.cy, WAY), lr: spring(Math.log(g.r), WAY), app: spring(g.app, .8), night: spring(g.night, .8), real: spring(g.real || 0, .8), pale: spring(g.pale, 1.3), air: spring(g.air, 1.2), foot: spring(g.foot, 1.2), low: spring(g.low, 1.2), show: spring(g.show, .8), pin: spring(g.pin ? 1 : 0, .5), floor: spring(g.floor ?? this.H * 1.6, .9) };
    this.turn = { q: quat(g.turn || facing(unit(24, -30), 0, .5)), w: [0, 0, 0] }; this.to = [...this.turn.q]; this.pin = g.pin;
  }

  // ---- where the planet stands on a page, and how it looks there
  where(page) { const g = this.place(page), ok = a => a.every(Number.isFinite); if (g.turn && !ok([...g.turn])) g.turn = g.pin = null; return ok([g.cx, g.cy, g.r]) && g.r > 0 ? g : { ...g, ...under(this.W, this.H) }; }
  place(page) {
    const a = this.app, W = this.W, H = this.H, s = this.scenes[page], body = a.bodyEl, dark = a.rootEl.classList.contains('dk') ? 1 : 0, none = () => ({ ...under(W, H), app: 1, pale: 0, air: 0, foot: 0, low: 1, night: dark, show: 1 });
    if (page === 'now') { const q = a.limbPlace?.(); return q && q.seen ? { ...q, app: 1, pale: 0, air: 0, foot: 0, low: 1, night: dark, show: 1 } : none(); }
    if (page === 'orbit') { const q = a.globePlace?.(); return q ? { ...q, app: 1, pale: 0, air: 0, foot: 0, low: 0, night: a.gMode?.() === 'ixora' ? 0 : 1, real: a.gMode?.() === 'earth' && this.sky?.real ? 1 : 0, show: 1 } : none(); }
    if (page === 'launches') { if (!s && !body.querySelector('.lring')) return none(); const q = s ? s.planet() : ringPlace(W, H), d = a.lp && unit(a.lp.lat, a.lp.lon); return { ...q, turn: q.turn || (d && facing(d, q.at[0], q.at[1])), app: 0, pale: 0, air: 1, foot: 1, low: ss(q.r / H, .5, .85), night: dark, show: 1 }; }
    if (body.querySelector('.xwrap')) return none(); const q = s ? s.planet() : discOf(gateView(W, H), BALL); return { ...q, app: 0, pale: 1, air: 1, foot: 1, low: 1, night: dark, show: q.gone ? 0 : 1 };
  }
  aim(first) {
    // a scene can move its planet a little (the mouse), and the globe can be turned by hand or get its pictures before it is there
    const l = this.live, S = this.S, a = this.app, v = l.page === 'orbit' && a.gv, key = (v ? [v.lon, v.lat, v.zoom, a.state?.rpm, a.gC, Math.round(a.panelR?.() || 0)].join() : '') + !!this.sky.real; if (!first && !l.scene && key === this.key) return; this.key = key; const g = this.where(l.page);
    // the globe has its own picture now and goes on living (it follows a flight, it zooms): the planet below goes along with it at once, or the two would pull at each other and never be done
    if (!first && l.page === 'orbit' && l.own.t) { S.cx.x += g.cx - S.cx.t; S.cy.x += g.cy - S.cy.t; S.lr.x += Math.log(g.r) - S.lr.t; if (g.turn) { this.turn.q = quat(g.turn); this.turn.w = [0, 0, 0]; } }
    S.cx.t = g.cx; S.cy.t = g.cy; S.lr.t = Math.log(g.r); for (const k of ['app', 'night', 'pale', 'air', 'foot', 'low', 'show']) S[k].t = g[k]; S.real.t = g.real || 0; S.floor.t = g.floor ?? this.H * 1.6; pace(S.floor, g.floor ? WAY : .9); if (g.turn) this.to = quat(g.turn);
    // the mark of the launch site stays on the planet when both pages have the same one
    const same = g.pin && this.pin && g.pin.reduce((s, x, i) => s + x * this.pin[i], 0) > .99999; S.pin.t = same || (g.pin && S.pin.x < .02) ? 1 : 0; if (g.pin && S.pin.x < .02) this.pin = g.pin;
  }
  arm(p) {
    p.scene = this.scenes[p.page] || null; if (p.live && p.scene && p.page === 'launches' && !this.app.bodyEl.querySelector('.lring')) p.scene = null; if (p.live && p.scene && p.page === 'explore' && this.app.bodyEl.querySelector('.xwrap')) p.scene = null;
    const q = PARTS[p.page], root = this.app.bodyEl, wide = this.W >= 900, all = s => (s ? [...root.querySelectorAll(s)].filter(e => e.getClientRects().length) : []), y = wide ? 56 : 40, d = p.items.length ? p.items.concat(p.late) : []; d.forEach(i => i.end());
    const late = this.W < 620 && p.page === 'launches' && p.scene ? .24 : 0;   // on a phone the ring comes up through the place where the words will stand
    p.items = all(!wide && q.small || q.rise).slice(0, 16).map((el, i) => item(el, Math.min(.76, .48 + late + i * .025), Math.min(1, .93 + i * .01), y)).concat(all(q.fade).map(el => item(el, .5, 1, 0)));
    p.layers.forEach(o => { o.el.style.transform = o.el.style.transformOrigin = ''; }); const r = this.app.rootEl.getBoundingClientRect(), own = all(q.own); p.late = own.concat(all(q.late)).map(el => item(el, 0, 1, 0));
    const g = own.length ? this.where(p.page) : null; p.layers = !g || !g.turn ? [] : own.map(el => { const b = el.getBoundingClientRect(); return { el, x: b.left - r.left, y: b.top - r.top, cx: g.cx, cy: g.cy, r: g.r }; }); p.dom = !p.scene && !(p.live && root.querySelector(STAGE));
    [p.items, p.late].forEach((l, i) => l.forEach(it => put(it, i ? p.own.x : p.p.x)));
  }
  /** the old page, taken out of the app but still on the screen, below the new one */
  ghost(p) {
    const s = p.shell, g = document.createElement('div'), c = document.createElement('div'), b = document.createElement('div'); g.className = s.cls + ' ghost'; g.style.cssText = s.css; if (s.stage) g.setAttribute('data-stage', ''); g.inert = true;
    c.className = s.ccls; Object.assign(c.style, { position: 'absolute', margin: 0, left: s.x + 'px', top: s.y + 'px', width: s.w + 'px', height: s.h + 'px' }); b.className = 'body'; b.style.cssText = s.bcss; b.append(...p.roots); c.append(b); g.append(c); this.box.append(g); p.ghost = g;
    s.scroll.forEach(([e, t, x]) => { const el = e === s.body ? b : e; el.scrollTop = t; el.scrollLeft = x; }); if (p.page === 'orbit') this.app.globeAgain?.();
    if (p.page === 'now' && this.S.pin.x > .5) { const m = g.querySelector('.hero>.edge:not(.fz) [data-lit]'); if (m) m.style.visibility = 'hidden'; }   // the launch site's mark goes along on the planet itself
  }
  drop(p) { this.parts = this.parts.filter(x => x !== p); [...p.items, ...p.late].forEach(i => { try { i.end(); } catch { /* fine */ } }); const r = p.release; p.release = null; r?.(); p.ghost?.remove(); }

  // ---- moving
  go() { if (!this.raf && this.on) this.raf = requestAnimationFrame(t => this.tick(t)); }
  tick(now) {
    this.raf = 0; if (!this.on || !this.sky) return; if (this.app.rootEl.classList.contains('dk') !== this.dk) return this.stop();   // day has become night on the way
    try {
      const dt = this.last ? Math.min(.05, (now - this.last) / 1000) : 1 / 60, S = this.S, l = this.live; this.last = now;
      // the page can turn out to be something else than it was when it came: its file has arrived, or you went on inside it
      if ((l.scene && this.scenes[l.page] !== l.scene) || (!l.dom && !l.scene && !this.app.bodyEl.querySelector(STAGE))) { this.arm(l); this.aim(true); }
      const wait = !l.dom && !l.scene?.ready(); this.aim(false); l.p.t = wait ? 0 : 1; if (!wait) l.w0 = undefined; else if (now - (l.w0 ??= now) > LATE) return this.stop();   // its scene does not come: the page is shown as it is, and says so itself
      const n = Math.max(1, Math.ceil(dt / .004)), h = dt / n, k = (TAU / WAY) ** 2, c = 2 * TAU / WAY, all = [...Object.values(S), ...this.parts.flatMap(p => [p.p, p.own])]; for (let i = 0; i < n; i++) { for (const s of all) step(s, h); swing(this.turn, this.to, k, c, h); }
      // close enough to stand still, for the eye: from here on the page may work
      const left = Math.max(Math.abs(S.cx.x - S.cx.t), Math.abs(S.cy.x - Math.exp(S.lr.x) - S.cy.t + Math.exp(S.lr.t)), Math.abs(Math.exp(S.lr.x) - Math.exp(S.lr.t)) * .5), off = Math.hypot(...between(this.turn.q, this.to));
      if (!l.landed && left < 4 && off < .012) { l.landed = true; l.since = now; this.app.planetHere?.(l.page); }
      if (l.landed && !l.own.t && !l.scene) { if (!l.late.length) l.own.x = l.own.t = 1; else if (!l.layers.length || now - l.since > PATIENCE) l.own.t = 1; }
      const R = Math.exp(S.lr.t), calm = all.every(s => { const e = s === S.cx || s === S.cy || s === S.floor ? .08 : s === S.lr ? .08 / R : .003; return Math.abs(s.x - s.t) < e && Math.abs(s.v) < e * 8; }), rest = calm && off < .12 / R && Math.hypot(...this.turn.w) < 1 / R;
      for (const p of this.parts.filter(p => !p.live && p.p.x < .004 && p.own.x < .004)) this.drop(p);
      if (rest) { for (const s of all) { s.x = s.t; s.v = 0; } this.turn.q = [...this.to]; this.turn.w = [0, 0, 0]; } if (!rest || !this.still) this.show(); this.still = rest;
      if (this.parts.length === 1 && l.landed && !wait && (l.scene ? rest : calm && l.own.t === 1)) return this.arrive();   // the globe turns by itself: once it is there it need not stand still
      // a device that can't keep up is spared the rest of it
      if (!wait) l.t0 ??= now; if (!l.landed && now - l.t0 > SLOW) { if (l.scene) return this.stop(); for (const q of all) { if (q !== l.own) q.x = q.t; q.v = 0; } this.turn.q = [...this.to]; this.turn.w = [0, 0, 0]; }   // it stands there at once; the globe's own picture still takes over only when it is ready, so nothing flickers
      if (rest && (wait || !l.own.t)) return void setTimeout(() => this.go(), 40); this.go();
    } catch (e) { this.fail(e); }
  }
  /** one picture: the planet, the pages in front of it */
  show() {
    const S = this.S, r = Math.exp(S.lr.x), at = { cx: S.cx.x, cy: S.cy.x, r }, d = this.dpr, B = mat(this.turn.q); let pin = [0, 0, 0, d];
    if (this.pin && S.pin.x > .01) { const n = [0, 1, 2].map(j => B[j * 3] * this.pin[0] + B[j * 3 + 1] * this.pin[1] + B[j * 3 + 2] * this.pin[2]); pin = [(at.cx + n[0] * r) * d, (at.cy - n[1] * r) * d, S.pin.x * ss(n[2], .02, .12) * S.show.x * (1 - S.pale.x), d]; }
    this.sky.draw({ dark: this.app.rootEl.classList.contains('dk') ? 1 : 0, planet: [at.cx * d, at.cy * d, r * d, 0], turn: B, pin, show: cl(S.show.x), low: cl(S.low.x), foot: cl(S.foot.x), app: cl(S.app.x), night: cl(S.night.x), real: cl(S.real.x), pale: cl(S.pale.x), air: cl(S.air.x), floor: S.floor.x * d, sun: this.sun, tuck: 2 * cl(this.parts.find(p => p.page === 'orbit')?.own.x || 0) });   // tuck: below the globe's own soft edge no dark one may show, or it would go with a jump
    const bed = this.app.bedEl; if (bed) this.box.firstChild.style.transform = bed.style.transform;   // the light on the page goes on breathing
    if (!this.app.rootEl.classList.contains('on-way')) this.app.rootEl.classList.add('on-way');   // the app writes its classes anew when something changes on the way (a replay begins); without this one its ground would cover the planet
    for (const p of this.parts) {
      const x = cl(p.p.x), o = cl(p.own.x); p.items.forEach(i => put(i, x)); p.late.forEach(i => put(i, o)); p.scene?.pass({ p: x, at });
      // the page's own picture of the planet goes along with it while the two change over
      if (o > .001) for (const y of p.layers) { if (p.live && p.page === 'orbit' && p.own.t && this.app.gR > 0 && this.app.gC) { y.cx = y.x + this.app.gC[0]; y.cy = y.y + this.app.gC[1]; y.r = this.app.gR; }   // where the globe has drawn itself just now, not where it stood when it came
        const k = r / y.r, m = Math.abs(k - 1) + Math.abs(at.cx - y.cx) + Math.abs(at.cy - y.cy) < .02 ? '' : `translate(${(at.cx - y.cx).toFixed(2)}px,${(at.cy - y.cy).toFixed(2)}px) scale(${k.toFixed(5)})`; if (y.m !== m) { y.m = m; y.el.style.transformOrigin = `${(y.cx - y.x).toFixed(1)}px ${(y.cy - y.y).toFixed(1)}px`; y.el.style.transform = m; } }
    }
  }
  /** the planet has landed and the page has its own: a scene first draws it itself, and only then does this one go */
  arrive() { const l = this.live; if (l.scene) { l.scene.pass(null); let n = 0; const f = () => { this.end = ++n < 3 ? requestAnimationFrame(f) : 0; if (n >= 3) this.finish(); }; this.end = requestAnimationFrame(f); } else this.finish(); }
  finish() {
    cancelAnimationFrame(this.raf); cancelAnimationFrame(this.end); this.raf = this.end = 0; this.on = false; this.swap = null; for (const p of [...this.parts]) { p.layers.forEach(y => { y.el.style.transform = y.el.style.transformOrigin = ''; }); if (p.live) try { p.scene?.pass(null); } catch (e) { console.error(e); } this.drop(p); } this.parts = [];
    this.app?.rootEl?.classList.remove('on-way'); if (this.box) { this.box.style.display = 'none'; this.box.querySelectorAll('.ghost').forEach(g => g.remove()); } this.sky?.size(1, 1);
  }
  /** at once: the new page as it is, without the rest of the way */
  stop() { if (this.on || this.end) { const l = this.live, p = l && !l.landed ? l.page : null; this.finish(); if (p) this.app?.planetHere?.(p); } }
  fail(e) { this.sky = null; console.error('Apogee, the way between the pages:', e); this.finish(); const p = this.app?.state?.tab; if (p) this.app.planetHere?.(p); }
}
export const travel = new Travel();
