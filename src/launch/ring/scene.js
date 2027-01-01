// The ring: launches standing in the order they leave, over the planet they leave from. The one in front is the one the words
// are about. Springs move everything, and nothing is drawn while nothing moves. Ring.js puts this into the app.
import { distancesOf } from '../../silhouettes/index.js';
import { Stage, CELLS } from './stage.js';
import { cl, mix, ss, unit, facing, ringPlace } from '../../planet/places.js';
import { relief } from '../../planet/sky.js';
import { waiting } from '../../boot/Loader.js';
import { nextOn, placeOf } from './order.js';

const TAU = Math.PI * 2, DAY = 864e5, p2 = n => String(n).padStart(2, '0');
const nrm = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };
const still = matchMedia('(prefers-reduced-motion: reduce)'), TAN = Math.tan(15 * Math.PI / 180);
const dayS = t => { const d = new Date(t); return d.toLocaleDateString([], { weekday: 'short' }) + ' ' + d.getDate(); }, hm = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/**
 * Builds the ring in its own element.
 * @param {{ dark: boolean, ring: { items: any[], rest: number }, id: string | null, wide: boolean,
 *   words: (o: any, wide: boolean, ring: any) => string, clock: (o: any) => string | null, act: (name: string, o: any) => void,
 *   lost: () => void, fail: (e: any) => void }} cb what the app gives it and wants to hear from it
 */
export function ringScene(cb) {
  const app = document.createElement('div'), ac = new AbortController(); app.className = 'xr';
  app.innerHTML = '<canvas aria-hidden="true"></canvas><div class="r-tags" aria-hidden="true"></div><section class="r-say"></section><p class="vh" aria-live="polite"></p><div class="r-bed" role="slider" tabindex="0" aria-label="Launches, in the order they leave"><canvas aria-hidden="true"></canvas></div>';
  const $ = s => app.querySelector(s), cv = $('canvas'), box = $('.r-say'), bedEl = $('.r-bed'), bc = $('.r-bed canvas'), tags = $('.r-tags'), on = (el, ev, f, o = {}) => el.addEventListener(ev, f, { ...o, signal: ac.signal });

  // ---- the launches
  let LS = [], ring = cb.ring, iL = 0, nextI = 0, LEN = 400, b0 = 0, DAYS = 30, dcount = [], tL = []; const made = new Map();
  let wide = cb.wide ? 1 : 0, dark = !!cb.dark, asleep = true, dead = false, raf = 0, lt = 0, drag = null, stage = null, F = {};
  let W = 1, HH = 1, ph = false, rail = 0, dpr = 1, G = { bx: .655, by: .775, wy: .765, band: 400 };

  // ---- a handful of springs; everything on screen follows from them
  const S = {}, spring = (n, x, resp, damp = 1, eps = 1e-3) => S[n] = { x, t: x, v: 0, k: (TAU / resp) ** 2, c: 2 * TAU * damp / resp, eps };
  spring('l', 0, .95, .94, .01); spring('w', wide, 1.35); spring('in', 0, 1.7); spring('px', 0, .7); spring('py', 0, .7); spring('d', dark ? 1 : 0, .5);
  spring('cx', 0, 1.5, 1, .2); spring('cy', 0, 1.5, 1, .2); spring('lr', 1, 1.5, 1, 1e-4); spring('nx', 0, 1.5); spring('ny', .8, 1.5);
  const step = (s, dt) => { const n = Math.max(1, Math.ceil(dt / .004)), h = dt / n; for (let i = 0; i < n; i++) { const a = -s.k * (s.x - s.t) - s.c * s.v; s.v += a * h; s.x += s.v * h; } if (Math.abs(s.x - s.t) < s.eps && Math.abs(s.v) < s.eps * 20) { s.x = s.t; s.v = 0; return false; } return true; };
  let dir = unit(28, -80), dirOn = false, dirT = dir, pinA = 0;

  /** new data: the ring is laid out again, and what you were looking at stays in front */
  function lay(r, id) {
    ring = r; const old = LS[iL], keep = id || (old && old.id), was = new Map(LS.map(o => [o.id, o])), now = Date.now();
    LS = r.items.map(o => { const w = was.get(o.id); return { ...o, pad: o.l.lat != null && o.l.lon != null ? unit(o.l.lat, o.l.lon) : null, cl: w && w.cl, so: w && w.so, ed: w && w.ed, ...cell(o) }; });
    nextI = nextOn(LS, now); const k = LS.findIndex(o => o.id === keep); iL = k >= 0 ? k : nextI;
    LEN = LS.length ? LS[LS.length - 1].s + 40 : 400; const s = LS[iL] ? LS[iL].s : 0; S.l.x += s - S.l.t; S.l.t = s; if (!old) S.l.x = s;
    const d = new Date(LS.length ? LS[0].t : now); d.setHours(0, 0, 0, 0); b0 = +d; DAYS = cl(Math.ceil(((LS.length ? LS[LS.length - 1].t : now) - b0) / DAY) + 4, 24, 120); dcount = Array.from({ length: DAYS }, (_, i) => LS.filter(l => Math.floor((l.t - b0) / DAY) === i));
    tags.textContent = ''; tL = LS.map(o => { const e = document.createElement('div'); e.className = 'r-tag'; e.innerHTML = `<span><b>${dayS(o.t)}</b> ${o.gone ? 'flown' : o.day ? 'open' : (o.l.prec === 'HR' || !o.state ? '~' : '') + hm(o.t)}</span>`; tags.append(e); return e; });
    const mk = []; if (LS.length) for (let i = 0; i < DAYS + 3; i++) { const t = b0 + i * DAY; mk.push([placeOf(LS, t), -5.5, -4.42, .3]); if (i < 14) for (let h = 6; h < 24; h += 6) mk.push([placeOf(LS, t + h * 36e5), -5.0, -4.42, .2]); }
    stage.marks(mk); bedS = ''; fit(); aim(); say(true); wake(); shapes();
  }
  // The silhouettes come out of the library one at a time, the nearest first, and keep their place in one picture. Until its own
  // is there a place on the ring is empty
  const PERSON = { c: 0, m: 1 }; let loading = null;
  function cell(o) { const q = made.get(o.k); return q && q.m ? { c: q.c, m: q.m, late: false } : { c: 0, m: 1, late: true }; }
  let ld = null, coming = false; const shown = () => { if (app.classList.contains('ready')) { if (!asleep) S.in.t = 1; return wake(); } if (coming) return; coming = true;
    const t = () => { if (dead) return; try { if (!stage.ready()) return void setTimeout(t, 16); } catch (e) { return cb.fail(e); } (ld ? ld.done() : Promise.resolve()).then(() => { if (dead) return; app.classList.add('ready'); if (!asleep) S.in.t = 1; wake(); }); }; t(); };
  function shapes() { return loading ||= (async () => {
    try {
      if (!made.has('person')) { const q = await distancesOf('person'); if (dead) return; Object.assign(PERSON, { c: stage.place(0, q.data), m: q.m }); made.set('person', PERSON); }
      for (;;) {
        const next = LS.map((l, i) => [l.k, Math.abs(i - iL)]).filter(([k]) => !made.has(k)).sort((a, b) => a[1] - b[1])[0]; if (!next || made.size >= CELLS) break;
        const slot = { c: made.size, m: 0 }; made.set(next[0], slot);
        try { const q = await distancesOf(next[0]); if (dead) return; stage.place(slot.c, q.data); slot.m = q.m; } catch { /* this one stays empty */ }
        for (const l of LS) if (l.k === next[0]) Object.assign(l, cell(l)); if (made.size > 5) shown(); else wake();
        if (made.size > 5) await new Promise(r => { setTimeout(r, 24); });
      }
    } catch { /* without silhouettes the ring and its words still work */ }
    if (!dead) shown(); })().finally(() => { loading = null; }); }

  function measure() {
    if (!app.isConnected) return; W = app.clientWidth || 1; HH = app.clientHeight || 1; ph = W < 620; rail = !ph && W < 900 ? 88 : 0; dpr = Math.min(devicePixelRatio || 1, ph ? 2.5 : 2);
    app.classList.toggle('ph', ph); app.classList.toggle('mid', !!rail); app.classList.toggle('low', !ph && HH < 640); app.classList.toggle('flat', !ph && HH < 480);
    G = { bx: ph ? .5 : W < 1000 ? .72 : .655, by: .775, wy: ph ? .60 : .765 }; fit();
    stage.size(W, HH, dpr); const r = bedEl.getBoundingClientRect(); bw = r.width; bh = r.height; bc.width = Math.max(1, bw * dpr); bc.height = Math.max(1, bh * dpr); bedS = ''; planet(true); wake();
  }
  // On a phone the words stand between the ring and the days. How much room that is depends on the phone's own bars, so the ring goes
  // as high as the tallest words on it need: the same height for every launch, and never a key under the days
  function fit() {
    if (ph) {
      const low = v => app.classList.toggle('low', v), was = app.classList.contains('wide'), p = document.createElement('section'); p.className = 'r-say'; p.style.visibility = 'hidden'; p.setAttribute('aria-hidden', 'true'); app.classList.remove('wide'); app.append(p);
      const T = (LS.length ? LS : [null]).map(o => cb.words(o, false, ring)), need = () => { let h = 0; for (const t of T) { p.innerHTML = t; h = Math.max(h, p.offsetHeight); } return h; }, by = gap => (bedEl.offsetTop - 14 - need() - gap) / HH;
      let g = 66; low(false); G.by = by(g); if (G.by < .345) { low(true); g = HH < 620 ? 50 : 60; G.by = by(g); } G.by = cl(G.by, .26, .435); app.style.setProperty('--gap', g + 'px'); p.remove(); app.classList.toggle('wide', was);
    }
    G.band = HH * G.by - (ph ? 70 : 74); app.style.setProperty('--by', HH * G.by + 'px');
  }
  document.fonts?.ready.then(() => { if (!dead && ph) measure(); });
  // the planet: where it stands
  function planet(snap) {
    const q = ringPlace(W, HH, wide), v = { cx: q.cx, cy: q.cy, lr: Math.log(q.r), nx: q.at[0], ny: q.at[1] }; for (const k in v) { S[k].t = v[k]; if (snap) { S[k].x = v[k]; S[k].v = 0; } }
  }
  // the planet on its way here or away from here (planet/travel.js): how far this page has come. The ring rises in front of it and
  // sinks again; the planet itself and the air are not drawn here meanwhile
  let way = null;
  const aim = () => { const p = LS[iL] && LS[iL].pad; if (p) dirT = p; };
  const hAt = s => { if (!LS.length) return 60; let i = 0; while (i < LS.length - 1 && LS[i + 1].s < s) i++; const a = LS[i], b = LS[Math.min(i + 1, LS.length - 1)]; return a === b ? a.h : mix(a.h, b.h, ss(s, a.s, b.s)); };
  const sizeK = h => ph ? 38 + h * .72 : 22.9 + h * .835;

  // ---- one frame
  function ringFrame(p, dt) {
    const w = S.w.x, s0 = S.l.x, asp = W / HH, h = hAt(s0), hv = G.band / HH, near = sizeK(h) / (hv * 2 * TAN), farL = ph ? 520 : LEN / (TAU - 1.05) * 2.25 / (2 * TAN * asp * .9), en = ss(p, .18, 1), d = Math.exp(mix(Math.log(near), Math.log(farL), w)) * mix(1.22, 1, en);
    const k = mix(1 / 130, ph ? 1 / 130 : (TAU - 1.05) / LEN, w), ey = mix(11.5 + h * .03, 96, w), ex = S.px.x * (3 + d * .035), eyy = Math.max(3, ey + S.py.x * (2 + d * .012) + (1 - en) * 26), tx = mix(G.bx, ph ? .5 : .56, w) * 2 - 1, ty = 1 - 2 * mix(G.by, G.wy, w) - (1 - en) * 1.5, fx = 1 / (TAN * asp), fy = 1 / TAN, cam = [fx, fy, tx + fx * ex / d, ty + fy * eyy / d], eye = [ex, eyy, d];
    const at = s => { const a = k * (s - s0); return { x: Math.sin(a) / k, z: (Math.cos(a) - 1) / k, a, vis: a > -1.25 && a < mix(3.7, TAU - 1.3, ss(w, .2, .8)) }; }, items = [], ao = []; let moving = false;
    const ease = (o, key, t, sp) => { o[key] ??= t; if (Math.abs(o[key] - t) > .004) { o[key] += (t - o[key]) * (still.matches ? 1 : 1 - Math.exp(-dt * sp)); moving = true; } else o[key] = t; return o[key]; };
    LS.forEach((o, i) => { const q = at(o.s); o.q = q; if (!q.vis) return; const nr = Math.min(9, Math.abs(i - iL)), rs = ss(p, .30 + nr * .035, .78 + nr * .024);
      const sx = (1 + fx * (q.x - ex) / (d - q.z) + cam[2]) / 2 * W, hw = o.r * 1.5 * fx * W / 2 / (d - q.z), ct = ph || i === iL || w > .5 || sx - hw > W * .47 ? 0 : 1; o.ct = ct; const c0 = ease(o, 'cl', ct, 7), clr = c0 * c0 * (3 - 2 * c0);   // whatever would stand behind the words goes down
      const st = o.state, solid = ease(o, 'so', st ? 1 : 0, 6), edge = ease(o, 'ed', i === nextI ? 1 : i === iL ? .62 : .16, 6), y = -(o.h + 5) * Math.max(1 - rs, clr) + (o.st.live && o.l.status === 'In Flight' ? o.h * .16 * rs * (1 - clr) : 0);   // one in flight has left its plate
      if (!o.gone && !o.late && y > -o.h - 4) items.push({ x: q.x, y, z: q.z, c: o.c, m: o.m, st, solid, edge, i, h: o.h, r: o.r, a: q.a }); if (Math.abs(q.a) < 1.9 && ao.length < 20) ao.push([q.x, q.z, o.r, Math.min(1, rs) * (1 - clr) * (o.gone ? .55 : .35 + .65 * solid)]); });
    const c = Math.round(s0 / 46); for (let j = c - 3; j <= c + 5; j++) { const v = Math.abs(Math.sin(j * 91.7)), n = v > .62 ? 2 : v > .22 ? 1 : 0; for (let u = 0; u < n; u++) { const q = at(j * 46 + 17 + u * 1.3 + v * 6), zz = 8 + v * 3.4; if (q.vis && Math.abs(q.a) < 2) items.push({ x: q.x + Math.sin(q.a) * zz, y: zz > 9.6 ? -.4 : 0, z: q.z + Math.cos(q.a) * zz, c: PERSON.c, m: PERSON.m, st: 0, solid: 1, edge: 0, person: 1 }); } }
    items.sort((a, b) => a.z - b.z); const nx = LS[nextI], f = LS[iL], fq = at(f.s);
    return { eye, cam, fog: d + (w > .5 ? 60 : 18), k, s0, span: [Math.max(-1.7 / k, -900), Math.min((TAU - 1.7) / k, 1500)], items, ao, green: [placeOf(LS, Date.now()), nx.s, ss(p, .8, 1), nx.state], pool: [fq.x, fq.z, f.gone ? 0 : ss(p, .8, 1) * (f.state ? 1 : .5) * (1 - w * .6), f.state], at, d, w, moving };
  }
  const proj = (s, x, y, z) => { const p = [x - s.eye[0], y - s.eye[1], s.eye[2] - z]; return [(1 + s.cam[0] * p[0] / p[2] + s.cam[2]) / 2 * W, (1 - s.cam[1] * p[1] / p[2] - s.cam[3]) / 2 * HH, p[2]]; };

  // ---- the days written on the rim
  const show = (e, a) => { a = +a.toFixed(3); if (e._a !== a) { e._a = a; e.style.opacity = a; e.style.visibility = a ? '' : 'hidden'; } }, put = (e, x, y) => { e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; };
  function place() {
    const s = F.ring, used = [], inBand = HH / (2 * TAN * s.d) > 5.1; tL.forEach(e => { e._n = 0; });
    for (const i of [iL, ...LS.keys()]) { const e = tL[i]; if (e._n) continue; const q = LS[i].q; if (!q || !q.vis || LS[i].ct && S.w.x < .5 || Math.abs(q.a) > 1.2) continue; if (ph && S.w.x < .5) continue; const v = proj(s, q.x + Math.sin(q.a) * 14.8, inBand ? -2.4 : -13.6, q.z + Math.cos(q.a) * 14.8), hw = 52; if (used.some(u => Math.abs(u - v[0]) < hw * 2) || v[0] < 40 || v[0] > W - 40) continue; used.push(v[0]); e._n = ss(Math.cos(q.a), .6, .85) * ss(S.in.x, .85, 1); put(e, v[0], v[1] - 8); e.classList.toggle('on', i === iL); }
    tL.forEach(e => show(e, e._n));
  }

  // ---- the words
  let said = null, sayT = 0;
  function say(force) {
    const o = LS[iL], h = cb.words(o, !!wide, ring); if (h === said && !force) return; if (h === said) return; const key = wide ? 'w' : o ? o.id : '', same = key === say.key || still.matches || !box.firstChild; { const x = document.createElement('div'); x.innerHTML = h; const w = [...x.querySelectorAll(':scope>:first-child,h1,h1+.r-sub')].map(e => e.textContent.trim()).join(', '), vh = app.querySelector('.vh'); if (vh.textContent !== w) vh.textContent = w; }   // read out when the launch or its state changes, without the clock that runs
    say.key = key; said = h; clearTimeout(sayT);
    app.classList.toggle('wide', !!wide); const o2 = LS[iL]; bedEl.setAttribute('aria-valuemin', 1); bedEl.setAttribute('aria-valuemax', Math.max(1, LS.length)); bedEl.setAttribute('aria-valuenow', iL + 1); bedEl.setAttribute('aria-valuetext', o2 ? o2.name || o2.l.name : '');
    if (same) { const f = box.contains(document.activeElement) && document.activeElement.dataset.a; box.innerHTML = h; if (f) box.querySelector(`[data-a="${f}"]`)?.focus({ preventScroll: true }); return; }
    const old = box.cloneNode(true); old.removeAttribute('aria-live'); old.setAttribute('aria-hidden', 'true'); old.inert = true; box.after(old); old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 130, fill: 'forwards' }).onfinish = () => old.remove();
    box.innerHTML = h; [...box.children].forEach((e, i) => e.animate([{ opacity: 0, transform: 'translateY(18px)', clipPath: 'inset(0 0 100% 0)' }, { opacity: 1, transform: 'none', clipPath: 'inset(-20% -10% -30% -10%)' }], { duration: 620, delay: 90 + i * 45, easing: 'cubic-bezier(.2,.75,.2,1)', fill: 'backwards' }));
  }
  let mins = 0; const tick = setInterval(() => { if (asleep || document.hidden) return; const c = box.querySelector('.r-clk[data-t]'); if (c && LS[iL]) { const h = cb.clock(LS[iL]); if (h && c.innerHTML !== h) c.innerHTML = h; } const m = Math.floor(Date.now() / 6e4); if (m !== mins) { mins = m; wake(); } }, 1000);

  // ---- the bed under the ring: every day as one fin
  let bw = 0, bh = 0, bedS = ''; const bx = i => 16 + (bw - 32) * (i + .5) / DAYS;
  const dayPos = s => { let t; if (s <= LS[0].s || LS.length < 2) t = LS[0].t; else { let i = 1; while (i < LS.length - 1 && LS[i].s < s) i++; t = mix(LS[i - 1].t, LS[i].t, cl((s - LS[i - 1].s) / (LS[i].s - LS[i - 1].s))); } return (t - b0) / DAY - .5; };
  function drawBed() { if (!LS.length) return; const pos = dayPos(S.l.x), sg = pos.toFixed(2); if (sg === bedS) return; bedS = sg; const c = bc.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, bw, bh); const base = bh - 9;
    for (let i = 0; i < DAYS; i++) { const L = dcount[i], n = L.length, x = bx(i), nr = Math.exp(-((i - pos) ** 2) / 5), h = Math.min(bh - 27, (n ? 13 + n * 5 : 5) + nr * (n ? 8 : 6)), w = n ? 3 : 1.5, d = new Date(b0 + i * DAY + DAY / 8); c.fillStyle = n ? (nr > .8 ? (L.some(l => l.state === 2) ? '#f6bd62' : '#8ff7bf') : L.every(l => !l.state) ? '#777d80' : '#e6e2d9') : '#4a5053'; c.beginPath(); c.roundRect(x - w / 2, base - h, w, h, w / 2); c.fill(); if ((d.getDate() === 1 && x < bw - 40) || (i === 0 && d.getDate() < 26)) { c.fillStyle = '#a9a59e'; c.font = "500 12px 'Red Hat Mono'"; c.fillText(d.toLocaleString([], { month: 'short' }).toUpperCase(), x - 1, 14); } } }

  // ---- the loop: draws while something moves, then sleeps
  function wake() { if (!raf && !asleep && stage && !way) { lt = 0; raf = requestAnimationFrame(frame); } }
  function frame(t) {
    raf = 0; if (asleep) return; if (way) { S.in.x = S.in.t = way.p; S.in.v = 0; dir = [...dirT]; pinA = 1; } const dt = lt ? Math.min(.05, (t - lt) / 1000) : .016; lt = t; let go_ = false;
    if (still.matches) for (const k in S) { S[k].x = S[k].t; S[k].v = 0; } else for (const k in S) if (!(drag && drag.on && k === 'l')) go_ = step(S[k], dt) || go_;
    { const q = 1 - Math.exp(-dt * 4.6), e = Math.hypot(dir[0] - dirT[0], dir[1] - dirT[1], dir[2] - dirT[2]); if (dirOn && e > .0006 && !still.matches) { const b = dir[0] * dirT[0] + dir[1] * dirT[1] + dir[2] * dirT[2] < -.9 ? [.02, .01, 0] : [0, 0, 0]; dir = nrm(dir.map((x, i) => x + (dirT[i] + b[i] - x) * q)); go_ = true; } else { dir = [...dirT]; dirOn = true; } const p = e < .05 && !wide && LS[iL] && LS[iL].pad ? 1 : 0; if (Math.abs(p - pinA) > .01) { pinA += (p - pinA) * (still.matches ? 1 : Math.min(1, dt * 9)); go_ = true; } else pinA = p; }
    const r = Math.exp(S.lr.x), cx = S.cx.x - S.px.x * 9, cy = S.cy.x + S.py.x * 5, B = facing(dir, S.nx.x, S.ny.x), p = S.in.x;
    F = { dark: S.d.x, dpr, w: S.w.x, basis: B, planet: [cx * dpr, cy * dpr, r * dpr, 0], pin: [(cx + S.nx.x * r) * dpr, (cy - S.ny.x * r) * dpr, pinA * ss(p, .6, 1), dpr], low: ss(r / HH, .5, .85), foot: 1, bare: !!way, ring: LS.length ? ringFrame(p, dt) : null };
    if (F.ring && F.ring.moving) go_ = true; stage.draw(F); if (F.ring) { place(); drawBed(); }
    if (way) return; if (go_ || (drag && drag.on)) raf = requestAnimationFrame(frame); else lt = 0;
  }

  // ---- moving
  function go(i, o = {}) { if (!LS.length) return; iL = cl(i, 0, LS.length - 1); S.l.t = LS[iL].s; aim(); if (o.walk) setWide(0); say(); wake(); }
  function setWide(w) { if (!LS.length) return; wide = w ? 1 : 0; S.w.t = wide; planet(); say(); wake(); }
  const nearest = s => { let b = 0; LS.forEach((o, i) => { if (Math.abs(o.s - s) < Math.abs(LS[b].s - s)) b = i; }); return b; }, at = e => { const r = app.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function hit(e) { const [x, y] = at(e), s = F.ring; let b = -1, bd = 1e9; if (!s) return b; for (const it of s.items) { if (it.person || Math.cos(it.a) < .1) continue; const p = proj(s, it.x, 0, it.z), q = proj(s, it.x, it.h + it.y, it.z), hw = Math.max(16, Math.abs(proj(s, it.x + it.r + 2, 0, it.z)[0] - p[0])); if (Math.abs(x - p[0]) < hw && y > q[1] - 8 && y < p[1] + 34 && p[2] < bd) { b = it.i; bd = p[2]; } } return b; }
  on(app, 'pointerdown', e => { if (e.target.closest('button,a,.r-bed') || !F.ring) return; drag = { x: e.clientX, y: e.clientY, s: S.l.x, id: e.pointerId, h: [[e.timeStamp, e.clientX]], on: false }; });
  on(app, 'pointermove', e => {
    if (e.pointerType === 'mouse' && !still.matches) { const [x, y] = at(e); S.px.t = (x / W - .5) * 2; S.py.t = -(y / HH - .5) * 2; if (!drag) app.style.cursor = !e.target.closest('button,a,.r-bed') && hit(e) >= 0 ? 'pointer' : ''; wake(); }
    if (!drag || e.pointerId !== drag.id) return; const dx = e.clientX - drag.x; if (!drag.on && Math.hypot(dx, e.clientY - drag.y) > 9) { if (Math.abs(dx) < Math.abs(e.clientY - drag.y)) { drag = null; return; } drag.on = true; drag.x = e.clientX; try { app.setPointerCapture(e.pointerId); } catch { /* fine */ } }
    if (!drag.on) return; drag.h.push([e.timeStamp, e.clientX]); if (drag.h.length > 6) drag.h.shift(); const mpp = F.ring.d * 2 * TAN / HH; let s = drag.s - (e.clientX - drag.x) * mpp * 1.15; const lo = LS[0].s, hi = LS[LS.length - 1].s, rb = x => 60 * Math.tanh(x / 90); if (s < lo) s = lo - rb(lo - s); if (s > hi) s = hi + rb(s - hi); S.l.x = s; S.l.v = 0; const i = nearest(s); if (i !== iL) { iL = i; aim(); say(); } wake(); });
  const end = e => { if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null; if (!d.on) { if (e.type === 'pointerup') { const i = hit(e); if (i >= 0) { if (i === iL && !wide) cb.act('open', LS[iL]); else go(i, { walk: true }); } } return; }
    const [t0, x0] = d.h[0], [t1, x1] = d.h[d.h.length - 1], v = t1 - t0 > 8 && e.timeStamp - t1 < 90 ? -(x1 - x0) / (t1 - t0) * 1000 * F.ring.d * 2 * TAN / HH : 0; S.l.v = cl(v, -900, 900); let i = nearest(S.l.x + v * .24); if (i === nearest(d.s) && Math.abs(S.l.x - d.s) > 9) i = cl(i + Math.sign(S.l.x - d.s), 0, LS.length - 1); go(i); };
  on(app, 'pointerup', end); on(app, 'pointercancel', end);
  let wl = 0; on(app, 'wheel', e => { e.preventDefault(); if (e.ctrlKey) return setWide(e.deltaY > 0); const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; if (e.timeStamp - wl < 150 || Math.abs(d) < 6) return; wl = e.timeStamp; go(iL + Math.sign(d)); }, { passive: false });
  on(window, 'keydown', e => { const t = e.target; if (asleep || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || (t.closest && t.closest('input,textarea,select,[contenteditable],[role=dialog],[role=menu]')) || document.querySelector('.ap [role=dialog],.xmenu,.xpal')) return;
    const k = e.key, btn = t.tagName === 'BUTTON' || t.tagName === 'A'; if (btn && !app.contains(t) && k !== 'Escape') return; if (k === 'ArrowRight' || k === 'ArrowLeft') go(iL + (k === 'ArrowRight' ? 1 : -1)); else if (k === 'Home') go(nextI); else if (k === 'Escape' && !wide) setWide(1); else if (k === 'Enter' && !btn) { if (wide) setWide(0); else if (LS[iL]) cb.act('open', LS[iL]); } else return; e.preventDefault(); });
  { let held = false; const mv = e => { if (!LS.length) return; const d = (e.clientX - bedEl.getBoundingClientRect().left - 16) / (bw - 32) * DAYS; let q = 0; LS.forEach((l, i) => { if (Math.abs((l.t - b0) / DAY - d) < Math.abs((LS[q].t - b0) / DAY - d)) q = i; }); if (q !== iL) go(q); }; on(bedEl, 'pointerdown', e => { held = true; try { bedEl.setPointerCapture(e.pointerId); } catch { /* fine */ } mv(e); }); on(bedEl, 'pointermove', e => held && mv(e)); for (const n of ['pointerup', 'pointercancel']) on(bedEl, n, () => { held = false; }); }
  on(app, 'click', e => { const a = e.target.closest('[data-a]'); if (!a) return; e.preventDefault(); if (a.dataset.a === 'back') setWide(1); else if (a.dataset.a === 'near') setWide(0); else cb.act(a.dataset.a, LS[iL]); });

  // ---- start, sleep, end
  on(cv, 'webglcontextlost', e => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; if (!dead) cb.lost(); });
  try { stage = new Stage(cv); } catch (e) { ac.abort(); clearInterval(tick); throw e; }
  relief().then(d => { if (dead) return; stage.relief(d); wake(); }).catch(() => { /* the ring stands without its planet */ });
  ld = waiting(app, 'Opening Launches');
  const ro = new ResizeObserver(measure); ro.observe(app); lay(cb.ring, cb.id);
  return {
    el: app, get id() { return LS[iL] ? LS[iL].id : null; }, get wide() { return !!wide; },
    attach() { asleep = false; S.in.x = still.matches ? 1 : .12; S.in.v = 0; if (stage.hasSil) S.in.t = 1; measure(); say(); wake(); },
    detach() { asleep = true; cancelAnimationFrame(raf); raf = 0; drag = null; way = null; app.classList.remove('way'); },
    /** where the planet stands behind the ring, the launch site you look at on it, and how it is lit there */
    planet() { const r = Math.exp(S.lr.x); return { cx: S.cx.x - S.px.x * 9, cy: S.cy.x + S.py.x * 5, r, turn: facing(dirT, S.nx.x, S.ny.x), pin: !wide && LS[iL] && LS[iL].pad ? dirT : null }; }, ready: () => app.classList.contains('ready'),
    /** @param {{ p: number } | null} v this page while the planet is on its way: drawn now, in step with it; null when it has landed */
    pass(v) { if (!v && !way) return; way = v; if (!v) { S.in.x = S.in.t = 1; S.in.v = 0; } app.classList.toggle('way', !!v); if (asleep) return; cancelAnimationFrame(raf); raf = 0; frame(performance.now()); },   // in the same moment: a page without its planet must not be seen, not even for one picture
    lay, say, go: id => { const i = LS.findIndex(o => o.id === id); if (i >= 0) go(i, { walk: true }); },
    dark(v) { if (v === dark) return; dark = v; S.d.t = v ? 1 : 0; wake(); },
    free() { dead = true; asleep = true; cancelAnimationFrame(raf); clearInterval(tick); ac.abort(); ro.disconnect(); try { stage.free(); } catch { /* fine */ } app.remove(); },
  };
}
