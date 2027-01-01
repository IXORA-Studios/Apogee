// In orbit: the IXORA globe, everything drawn on it, picking, following and replays.
// Mixed into Logic (logic.js): `this` is the app.
import { catalog, ecef, facts, swarmAt, gmst as realGmst, GROUP_LABEL } from '../sky/catalog';
import { makeSwarm } from '../sky/swarm';
import { launchPath } from '../launch/path.js';
import { archived } from '../launch/archive.js';
import { launchById } from '../sky/launches';
import { station } from '../sky/stations';
import { globeSand, globeSandSteer, globeSandStop } from '../sound/sand';
import { replayIgnition, replayIgnitionStop } from '../sound/engine';
import { P as exP } from '../explore/links.js';
import { travel } from '../planet/travel.js';
import { reportBug } from '../report';

export default {
  gKick() { if (this.gTo && this.gLoop) { clearTimeout(this.gTo); this.gTo = 0; this.graf = requestAnimationFrame(this.gLoop); } if (this.closeV && this.closeV.alive) this.closeV.kick(); },
  // a launch chosen on the globe: its planned path (estimated) and the time the drum is showing
  lpSel() { const id = String(this.state.osel || ''); if (!id.startsWith('L:')) return null; const lv = launchById(id.slice(2)), ar = archived(id.slice(2)), l = lv && ((lv.timeline || []).length || !ar) ? lv : ar || lv; if (!l) return null; // a past flight without a published plan replays from the archive's typical one
    if (!this.lpC || this.lpC.l !== l) this.lpC = { id: l.id, net: l.net, l, P: launchPath(l) };   /* any fresh copy of the launch (a new time, a new landing, a new plan) redraws its path */ return this.lpC.P ? this.lpC : null; },
  // replay mode: the side panel slides away and the replay panel takes the right of the globe
  enterRp(s) { this.needTex(); if (!this.lpSel()) return; this.rpStart = s; this.setState({ rpm: true, follow: true, gTouched: true, gmenu: false }); this.gKick(); },
   // follow: the globe keeps the rocket in view
  exitRp() { if (!this.state.rpm) return; replayIgnitionStop(); this.setState({ rpm: false, rpEpoch: (this.state.rpEpoch || 0) + 1 }); this.gKick(); },
  lpSetT(s, t0) { const v = Math.abs(s - ((Date.now() - t0) / 1000)) < 1 ? null : s; if ((v == null) !== (this.lpS == null) || (v != null && Math.abs(v - this.lpS) > 1e-3)) { const was = this.lpS; if (v != null && was != null) { const d = v - was; if (d > 0 && d < 2 && was < -3.2 && v >= -3.2) replayIgnition(v); else if (d < 0 || d > 30) replayIgnitionStop(); } else replayIgnitionStop(); this.lpS = v; this.gKick(); } },
  lpTime(L) { const met = (Date.now() - Date.parse(L.l.net)) / 1000; return this.lpS != null ? this.lpS : met; },
  // ---------- In orbit: the IXORA globe (WebGL2, IXORA mode), the craft drawn over it ----------
  orbObjs() {
    if (this.OB) return this.OB;
    const mk = (id, name, inc, alt, raan, ph, extra) => ({ id, name, inc, alt, raan, ph, P: 2 * Math.PI * Math.sqrt(Math.pow(6371 + alt, 3) / 398600.4) / 60, ...extra });
    const OB = [mk('iss', 'ISS', 51.64, 418, 121, 0, { dot: 'g', crew: null, kind: 'Crewed station', chips: [], chipTitle: 'Docked now', col: '63,224,138' }),
      mk('css', 'Tiangong', 41.47, 385, 302, 2.2, { dot: 'p', crew: null, kind: 'Crewed station', chips: [], chipTitle: 'Docked now', col: '184,166,224' }),
      mk('hst', 'Hubble', 28.47, 515, 205, 1.3, { dot: 'h', crew: 0, kind: 'Space telescope', chips: [], col: '240,211,142' })];
    // a sample of the Starlink shells: planes spread round the equator, satellites spread round each plane
    const sl = []; [[53, 550, 9], [43, 540, 6], [70, 570, 4], [97.6, 560, 5]].forEach(([inc, alt, planes], s) => { for (let pl = 0; pl < planes; pl++) for (let k = 0; k < 10; k++) sl.push(mk('sl', '', inc, alt, pl * 360 / planes + s * 13, k * Math.PI / 5 + pl * .37)); });
    this.SL = sl;
    const cat = catalog();
    if (cat) {
      const ids = { iss: 25544, css: 48274, hst: 20580 };
      for (const o of OB) { const k = Array.prototype.indexOf.call(cat.norad, ids[o.id]); if (k >= 0) this.catFacts(o, k); }
      if (this.pickObj && !OB.some(o => o.cat === this.pickObj.cat)) OB.unshift(this.pickObj);
    }
    for (const o of OB) {
      const S = (o.id === 'iss' || o.id === 'css') && station(o.id);
      if (S) { if (S.crew != null) o.crew = S.crew; o.chips = [...new Set(S.docked.map(d => d.craft.name.replace(/\s*\(.*\)\s*$/, '')))]; }
    }
    return (this.OB = OB);
  },
  // fill a craft's numbers from its real orbit (SGP4, now)
  catFacts(o, k) { const f = facts(k, Date.now()); o.cat = k; if (f) { o.alt = f.alt; o.P = f.period; o.inc = f.inc; o.spd = f.speed; } return o; },
  catObj(k) {
    const cat = catalog(), g = cat.groups[cat.group[k]], nm = cat.name[k];
    const named = { 25544: 'iss', 48274: 'css', 20580: 'hst' }[cat.norad[k]];
    if (named) return this.orbObjs().find(o => o.id === named);
    const pretty = nm.replace(/\s+/g, ' ').replace(/(^|[\s(-])([A-Z])([A-Z]+)/g, (m, a, b, c) => a + b + c.toLowerCase()).replace(/\bIss\b/, 'ISS');
    return this.catFacts({ id: 'cat:' + cat.norad[k], name: pretty, kind: GROUP_LABEL[g] || 'Satellite', crew: 0, chips: [], dot: g === 'starlink' ? 's' : 'c', col: { starlink: '130,180,250', oneweb: '184,150,240', kuiper: '250,160,120', gps: '250,215,110', galileo: '250,215,110', glonass: '250,215,110', beidou: '250,215,110', science: '90,220,170' }[g] || '170,176,180', norad: cat.norad[k], cospar: cat.cospar[k], group: g, inc: 0, alt: 0, P: 90, raan: 0, ph: 0 }, k);
  },
  isStarlinkSel() { const id = String(this.state.osel || ''); if (!id.startsWith('cat:')) return false; const o = this.pickObj && this.pickObj.id === id ? this.pickObj : null; return !!o && /starlink/i.test(o.name || ''); },
  pickCat(k) {
    const o = this.catObj(k); if (!o) return;
    if (o.id.startsWith('cat:')) { this.pickObj = o; this.OB = null; }
    this.setState({ osel: o.id, oq: '' }); if (this.gv) { this.gv.fly = true; this.gv.touch = performance.now(); }
  },
  isHidden(id) { return !!(this.state.hide || {})[id]; },
  toggleHide(id) {
    const h = { ...(this.state.hide || {}) }; if (h[id]) delete h[id]; else h[id] = 1;
    try { localStorage.setItem('apogee.hide', JSON.stringify(h)); } catch (e) {}
    this.gK = ''; this.setState({ hide: h });
  },
  // the families shown as rows, each can be focused or hidden
  groupDefs() {
    return [['g:starlink', 'Starlink', ['starlink'], 's'], ['g:oneweb', 'OneWeb', ['oneweb'], 'o'], ['g:kuiper', 'Kuiper', ['kuiper'], 'k'],
      ['g:nav', 'Navigation', ['gps', 'galileo', 'glonass', 'beidou'], 'n', 'GPS, Galileo, GLONASS, BeiDou'], ['g:science', 'Science', ['science'], 'h'], ['g:other', 'Everything else', ['other'], 'c']];
  },
  groupStats(gs) {
    const cat = catalog(); if (!cat) return null; this.gst = this.gst && this.gst.cat === cat ? this.gst : { cat, m: {} };
    const key = gs.join(); if (this.gst.m[key]) return this.gst.m[key];
    const ix = gs.map(g => cat.groups.indexOf(g)), alts = [], incs = [];
    for (let k = 0; k < cat.n; k++) if (ix.includes(cat.group[k])) { const o = k * 12; alts.push((cat.gpu[o + 3] - 1) * 6378.137); incs.push(cat.gpu[o + 2] * 180 / Math.PI); }
    alts.sort((a, b) => a - b); incs.sort((a, b) => a - b);
    const q = (a, f) => a.length ? a[Math.min(a.length - 1, Math.floor(a.length * f))] : 0, r5 = x => Math.round(x / 10) * 10;
    const st = { n: alts.length, lo: r5(q(alts, .05)), hi: r5(q(alts, .95)), il: q(incs, .05), ih: q(incs, .95) };
    return (this.gst.m[key] = st);
  },
  // orbital planes of the chosen shell or group: members clustered by where their orbits cross the equator (RAAN), refreshed each minute
  planes(t) {
    const cat = catalog(), st = this.state; if (!cat) return [];
    const sl = cat.groups.indexOf('starlink'), d = st.osel === 'stl' ? null : this.groupDefs().find(x => x[0] === st.osel);
    if (st.osel === 'stl' && !(st.shell >= 0)) return []; if (st.osel !== 'stl' && !d) return [];
    const gi = d ? d[2].map(x => cat.groups.indexOf(x)) : [sl], key = [cat.t0, st.osel, st.shell, Math.floor(t / 60000)].join('|');
    if (this.plK === key) return this.plV; const ts = (t - cat.t0) / 1000, m = [];
    for (let k = 0; k < cat.n; k++) { const o = k * 12, gr = cat.gpu[o + 10]; if (!gi.includes(gr)) continue; if (st.osel === 'stl' && cat.gpu[o + 11] !== st.shell) continue;
      const W = ((cat.gpu[o + 4] + cat.gpu[o + 8] * (ts - cat.gpu[o + 7])) % 6.2832 + 6.2832) % 6.2832; m.push([W, cat.gpu[o + 2], cat.gpu[o + 3]]); }
    m.sort((a, b) => a[0] - b[0]); const cl = [], gap = .8 * Math.PI / 180;
    for (const x of m) { const c = cl[cl.length - 1]; if (c && x[0] - c.last < gap) { c.s.push(x); c.last = x[0]; } else cl.push({ s: [x], last: x[0] }); }
    if (cl.length > 1 && cl[0].s[0][0] + 6.2832 - cl[cl.length - 1].last < gap) { const f = cl.shift(); f.s.forEach(x => cl[cl.length - 1].s.push([x[0] + 6.2832, x[1], x[2]])); }
    const sizes = cl.map(c => c.s.length).sort((a, b) => a - b), med = sizes[sizes.length >> 1] || 1;
    const out = cl.filter(c => c.s.length >= Math.max(3, med * .25)).map(c => { const n = c.s.length, av = j => c.s.reduce((a, x) => a + x[j], 0) / n; return { W: av(0), i: av(1), a: av(2) }; }).slice(0, 220);
    out.sl = st.osel === 'stl'; this.plK = key; this.plV = out; return out;
  },
  hiddenGroups() { const h = this.state.hide || {}; return this.groupDefs().filter(d => h[d[0]]).flatMap(d => d[2]); },
  // a tap on the globe picks the nearest craft within reach of the finger
  pickAt(e, pj) {
    const cat = catalog(), el = this.gEl, v = this.gv; if (!cat || !el || !v) return true;
    const rc = el.getBoundingClientRect(), x0 = e.clientX - rc.left, y0 = e.clientY - rc.top, W0 = rc.width, H0 = rc.height;
    const R0 = this.gR || 150, cx = W0 / 2, cy = H0 * .53, B = this.gBasis(), P = this.swBuf = swarmAt(Date.now(), this.swBuf);
    let best = -1, bd = (e.pointerType === 'touch' ? 24 : 14) ** 2; const hg = this.hiddenGroups().map(g => cat.groups.indexOf(g));
    for (let k = 0; k < cat.n; k++) {
      if (hg.includes(cat.group[k])) continue;
      const a = P[k * 3], b = P[k * 3 + 1], c = P[k * 3 + 2];
      if (pj) { const q = pj([a, b, c]); if (!q[2]) continue; const dx = q[0] - x0, dy = q[1] - y0, d = dx * dx + dy * dy; if (d < bd || (d < bd * 1.5 && cat.group[k] === 0)) { bd = d; best = k; } continue; }
      const x = a * B.E[0] + b * B.E[1] + c * B.E[2], y = a * B.N[0] + b * B.N[1] + c * B.N[2], z = a * B.C[0] + b * B.C[1] + c * B.C[2];
      if (z < 0 && x * x + y * y < 1) continue;
      const dx = cx + x * R0 - x0, dy = cy - y * R0 - y0, d = dx * dx + dy * dy;
      if (d < bd || (d < bd * 1.5 && cat.group[k] === 0)) { bd = d; best = k; }
    }
    if (best >= 0) this.pickCat(best);
    return best >= 0;
  },
  // earth-fixed unit-ish position of a craft at time t (ms); radius in earth radii
  satPos(o, t) {
    if (o.cat != null) { const p = ecef(o.cat, t); if (p) return p; }
    const r = Math.PI / 180, ts = t / 1000, u = o.ph + 2 * Math.PI * ts / (o.P * 60), i = o.inc * r, W = o.raan * r, cu = Math.cos(u), su = Math.sin(u);
    const x = Math.cos(W) * cu - Math.sin(W) * Math.cos(i) * su, y = Math.sin(W) * cu + Math.cos(W) * Math.cos(i) * su, z = Math.sin(i) * su;
    const th = 2 * Math.PI * (ts / 86164.1) + 1.75, c = Math.cos(th), s = Math.sin(th), k = 1 + o.alt / 6371;
    return [(x * c + y * s) * k, (-x * s + y * c) * k, z * k];
  },
  inertialPos(o, t, u) { if (o.cat != null) { const p = ecef(o.cat, t + u / (2 * Math.PI) * o.P * 60000, t); if (p) return p; } const r = Math.PI / 180, i = o.inc * r, W = o.raan * r, cu = Math.cos(u), su = Math.sin(u), x = Math.cos(W) * cu - Math.sin(W) * Math.cos(i) * su, y = Math.sin(W) * cu + Math.cos(W) * Math.cos(i) * su, z = Math.sin(i) * su, th = 2 * Math.PI * (t / 1000 / 86164.1) + 1.75, c = Math.cos(th), s = Math.sin(th), k = 1 + o.alt / 6371; return [(x * c + y * s) * k, (-x * s + y * c) * k, z * k]; },
  // the point of the planet under a screen point (canvas px), or null off the disc
  gUnproj(x, y) {
    const R = this.gR, C = this.gC; if (!R || !C) return null; const X = (x - C[0]) / R, Y = (C[1] - y) / R, q = X * X + Y * Y; if (q >= .995) return null;
    const Z = Math.sqrt(1 - q), B = this.gBasis(); return [0, 1, 2].map(i => X * B.E[i] + Y * B.N[i] + Z * B.C[i]);
  },
  // turn the planet (north up) so the point p lands under screen point (x, y): solved exactly for an orthographic view
  gAim(p, x, y, R, cx, cy) {
    const v = this.gv, X = (x - cx) / R, Y = (cy - y) / R; if (X * X + Y * Y >= .995) return false;
    const phi = Math.asin(Math.max(-1, Math.min(1, p[2]))), lam = Math.atan2(p[1], p[0]), cp = Math.cos(phi); if (Math.abs(X) >= cp) return false;
    const d = Math.asin(X / cp), c = cp * Math.cos(d), rho = Math.hypot(Math.sin(phi), c), gam = Math.atan2(c, Math.sin(phi));
    const phi0 = Math.acos(Math.max(-1, Math.min(1, Y / rho))) - gam, la = phi0 * 180 / Math.PI; if (la < -80 || la > 80) { v.lat = Math.max(-80, Math.min(80, la)); return false; }
    v.lat = la; v.lon = (lam - d) * 180 / Math.PI; return true;
  },
  /** the middle of the globe on its stage. In a replay on a phone it stands in the room the panel leaves free, whether that is up or pulled down to its bar */
  gMid(W0, H0, Wv) { const wide = (this.rootEl ? this.rw || this.rootEl.clientWidth : W0) >= 900; return [wide ? Wv / 2 : W0 / 2, this.midY ?? this.midTo(H0, wide)]; },
  midTo(H0, wide) {
    if (!this.state.rpm || wide) return H0 * .53; const now = performance.now(), c = this.fRc; if (c && c.H0 === H0 && now - c.t < 300) return c.y;
    let y = H0 * .2; const st = this.gEl && this.gEl.closest('.ostage'), pn = st && st.querySelector('.rpanel'); if (pn && pn.offsetHeight) { const a = st.getBoundingClientRect(), top = pn.getBoundingClientRect().top - a.top; y = Math.max(H0 * .16, Math.min(H0 * .5, top / 2)); } this.fRc = { t: now, H0, y }; return y; },
  // one step of the zoom towards its target; the point it was asked at stays where it is. Aimed at the same middle the globe is drawn round:
  // with any other one (the stage's own, before) every notch of a wheel turned the globe
  gZoomStep(dt, baseR, mid) {
    const v = this.gv; if (Math.abs(v.zt - v.zoom) <= .0005) return false;
    v.zoom = Math.exp(Math.log(v.zoom) + (Math.log(v.zt) - Math.log(v.zoom)) * (1 - Math.exp(-dt * 14))); if (Math.abs(v.zt - v.zoom) < .002) v.zoom = v.zt;
    if (v.za && v.za.p) this.gAim(v.za.p, v.za.x, v.za.y, baseR * v.zoom, mid[0], mid[1]); return true;
  },
  gZoomTo(z, x, y) {
    const v = this.gv; if (!v) return; if (this.closeOn && this.closeV) { this.closeV.zoomStep(z > (v.zt || 1) ? 1 : -1); return; }   // one globe: the keys keep zooming the near view
    if (z > 6 && (v.zt || 1) >= 5.99 && !this.closeOn) { this.openClose({}); return; }
    if (z < 1 && (v.zt || 1) <= 1.001 && !this.closeOn) { this.openClose({ space: 'moon' }); return; }   // and out the other way: past the globe's edge, to the Moon
    const zt = Math.max(1, Math.min(6, z)); if (Math.abs(zt - (v.zt || 1)) < 1e-4) return;
    if (x == null && this.gC) { x = this.gC[0]; y = this.gC[1]; } v.zt = zt; v.za = { p: this.gUnproj(x, y), x, y }; v.touch = performance.now(); v.fly = false; this.gKick();
  },
  gPt(e) { const r = (this.ovEl || e.currentTarget).getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; },
  // nothing chosen: every craft drawn alike, the panel gives the overview
  deselect() { if (this.state.osel === 'none') return; this.setState({ osel: 'none', follow: false, ddOpen: false }); if (this.gv) { this.gv.fly = false; this.gv.touch = performance.now(); } },
  gBasis(v = this.gv) { const r = Math.PI / 180, la = v.lat * r, lo = v.lon * r, C = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)], E = [-Math.sin(lo), Math.cos(lo), 0], N = [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)]; return { E, N, C }; },
  /** where the globe stands in the window and which side of the Earth looks at you (planet/travel.js) */
  globePlace() {
    const cv = this.gEl, v = this.gv, root = this.rootEl; if (!cv || !cv.isConnected || !v || !root) return null; const a = root.getBoundingClientRect(), W0 = cv.clientWidth, H0 = cv.clientHeight; if (!W0 || !H0) return null;
    // measured from the stage it stands on: the canvas itself is moved along with the planet on the way, and measured from there every step would push the next one further
    const o = cv.offsetParent || cv, q = o.getBoundingClientRect(), b = { left: q.left + (o === cv ? 0 : o.clientLeft + cv.offsetLeft), top: q.top + (o === cv ? 0 : o.clientTop + cv.offsetTop) };
    // the first look goes to the chosen craft: the planet comes in already turned to it
    if (v.fly && travel.busy('orbit') && !this.lpSel()) { const o = this.orbObjs().find(o => o.id === this.state.osel); if (o) { const p = this.satPos(o, Date.now()); v.lat = Math.max(-70, Math.min(70, Math.asin(p[2] / Math.hypot(...p)) * 180 / Math.PI)); v.lon = Math.atan2(p[1], p[0]) * 180 / Math.PI; v.fly = false; } }
    // a flight was chosen on another page: the planet comes in already turned to it and as near as it will be looked at
    const LP = travel.busy('orbit') && this.lpFly && this.lpSel(); if (LP) { const p = LP.P.at(Math.max(0, Math.min(LP.P.tEnd, this.lpTime(LP) ?? 0))).p; v.lat = Math.max(-70, Math.min(70, Math.asin(p[2] / Math.hypot(...p)) * 180 / Math.PI)); v.lon = Math.atan2(p[1], p[0]) * 180 / Math.PI; v.zoom = v.zt = Math.max(v.zt || 1, 1.9); v.za = null; v.hold = true; v.fly = this.lpFly = false; v.touch = performance.now(); }
    if (travel.busy('orbit')) this.midY = this.fRc = null; this.pRc = null; const Wv = W0 - this.panelR(), m = this.gMid(W0, H0, Wv), at = B => ({ cx: b.left - a.left + m[0], cy: b.top - a.top + m[1], turn: [...B.E, ...B.N, ...B.C] }), n = this.closeOn && this.closeV;
    // out of the near view: the same side of the Earth, about as near
    if (n && n.lon && n.ld) return { ...at(this.gBasis({ lon: n.lon.x, lat: n.lat.x })), r: Math.min(H0 * 3, n.constructor.rFor(n.ld.x, n.H)) };
    return { ...at(this.gBasis()), r: Math.min(Wv * (Wv >= 640 ? .36 : .42), H0 * .4) * (v.zoom || 1) };
  },
  /** the globe's page is leaving with its canvas still on the screen: draw it once more, since a canvas that is moved can lose its picture */
  globeAgain() { if (!this.gEl || !this.gEl.isConnected || this.closeOn) return; this.gK = ''; this.gLast = 0; this.gFrame(performance.now()); },
  gInit(cv) {
    let gl = null; try { gl = cv.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false }); } catch (e) {}
    if (!gl || !this.texImg) return null;
    // a phone can drop the GPU's state (memory pressure, the app backgrounded): keep the page alive, say so, and rebuild when it comes back
    if (!cv._lossWired) { cv._lossWired = true;
      cv.addEventListener('webglcontextlost', e => { e.preventDefault(); this.gGL = null; this.gLost = true; this.forceUpdate();
        clearTimeout(this.gLostT); this.gLostT = setTimeout(() => { if (!this.gLost || !cv.isConnected) return; this.gLost = false; this.gTried = this.gNoGL = true; this.gGL = null; this.gCpuSig = ''; this.gK = ''; this.forceUpdate(); this.gKick(); }, 8000); });   // it doesn't come back: go on without it
      cv.addEventListener('webglcontextrestored', () => { clearTimeout(this.gLostT); cv._cpu?.remove(); cv._cpu = null; cv.style.visibility = ''; this.gLost = false; this.gTried = false; this.gK = ''; this.forceUpdate(); this.gKick(); }); }
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; } return s; };
    const vs = sh(gl.VERTEX_SHADER, '#version 300 es\nin vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }'), fs = sh(gl.FRAGMENT_SHADER, this.gShader()); if (!vs || !fs) return null;
    const pr = gl.createProgram(); gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const al = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(al); gl.vertexAttribPointer(al, 2, gl.FLOAT, false, 0, 0);
    const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.texImg);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const U = {}; ['T', 'Dy', 'Nt', 'M', 'S', 'Lw', 'R', 'swL', 'swA', 'C', 'TS', 'hasD', 'hasN', 'md0', 'md1', 'kind', 'tt', 'spread', 'dur', 'lightPg', 'dim', 'liftAt', 'bPos', 'sty', 'fl', 'pul', 'rt', 'mdT'].forEach(k => U[k] = gl.getUniformLocation(pr, k));
    gl.useProgram(pr); gl.uniform1i(U.T, 0); gl.uniform1i(U.Dy, 1); gl.uniform1i(U.Nt, 2); gl.uniform2f(U.TS, this.texImg.width, this.texImg.height);
    const G = { gl, U, has: {}, pr, P: null, T: [tx] };
    // the particles: 26,000 points on a sunflower spiral over the sphere, each a short streak drawn as one instanced quad
    try {
      const pvs = sh(gl.VERTEX_SHADER, this.gPartVS()), pfs = sh(gl.FRAGMENT_SHADER, this.gPartFS());
      if (pvs && pfs) {
        const pp = gl.createProgram(); gl.attachShader(pp, pvs); gl.attachShader(pp, pfs); gl.linkProgram(pp);
        if (gl.getProgramParameter(pp, gl.LINK_STATUS)) {
          const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
          const qb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
          const lc = gl.getAttribLocation(pp, 'cn'); gl.enableVertexAttribArray(lc); gl.vertexAttribPointer(lc, 2, gl.FLOAT, false, 0, 0);
          const N = (cv.clientWidth || 800) < 640 ? 42000 : 72000, dat = new Float32Array(N * 4); for (let i = 0; i < N; i++) { const z = 1 - 2 * (i + .5) / N, rr = Math.sqrt(1 - z * z), ph = i * 2.399963229728653; dat[i * 4] = Math.cos(ph) * rr; dat[i * 4 + 1] = Math.sin(ph) * rr; dat[i * 4 + 2] = z; const h = Math.sin(i * 12.9898) * 43758.5453; dat[i * 4 + 3] = h - Math.floor(h); }
          const ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ib); gl.bufferData(gl.ARRAY_BUFFER, dat, gl.STATIC_DRAW);
          const lp = gl.getAttribLocation(pp, 'pd'); gl.enableVertexAttribArray(lp); gl.vertexAttribPointer(lp, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(lp, 1);
          gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, b);
          const PU = {}; ['T', 'Dy', 'M', 'C', 'VP', 'Ax', 'R', 'dpr', 'tt', 'spread', 'dur', 'hasD', 'lightPg', 'kind', 'md0', 'md1', 'caus', 'style', 'bPos', 'nK', 'rt', 'mdT'].forEach(k => PU[k] = gl.getUniformLocation(pp, k));
          gl.useProgram(pp); gl.uniform1i(PU.T, 0); gl.uniform1i(PU.Dy, 1); gl.useProgram(pr);
          G.P = { pr: pp, vao, N, U: PU };
        }
      }
    } catch (e) { G.P = null; } this.gAux(G, 'night'); if ((this.state.gmode || '') === 'earth') this.gAux(G, 'day');
    return G;
  },
  // the Earth imagery (NASA Blue Marble by day, Black Marble lights by night, from the IXORA globe board), loaded once, mipmapped
  gAux(G, k) {
    if (!G || G.has[k] || G['ld' + k]) return; G['ld' + k] = true;
    const img = new Image(); img.decoding = 'async';
    img.onload = () => { this['img_' + k] = img; if (this.gGL !== G) return; const gl = G.gl, tx = gl.createTexture(); let pic = img; G.T.push(tx);
      if (k === 'night' && ((navigator.deviceMemory || 8) < 4 || Math.min(innerWidth, innerHeight) < 500)) { pic = document.createElement('canvas'); pic.width = 2048; pic.height = 1024; pic.getContext('2d').drawImage(img, 0, 0, 2048, 1024); }   /* on a phone the lights of the night need no more, and it saves 33 MB */
      gl.activeTexture(k === 'day' ? gl.TEXTURE1 : gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, tx); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, pic); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.activeTexture(gl.TEXTURE0); G.has[k] = true; this.gK = ''; if (k === 'day') this.forceUpdate(); this.gKick(); };
    img.onerror = () => { setTimeout(() => { G['ld' + k] = false; if (this.gGL === G && (k === 'night' || this.gMode() === 'earth')) this.gAux(G, k); }, 20000); };   // until then the globe is graphite
    img.src = k === 'day' ? 'tex/earth-day.jpg' : 'tex/earth-night.jpg';
  },
  gMode() { const m = this.state.gmode; return m || (this.rootEl && this.rootEl.classList.contains('dk') ? 'graphite' : 'ixora'); },
  gStart() {
    if (this.gRun) return; this.gRun = true; this.needTex();
    // fetch the near view's code while idle, so zooming in hands over at once
    if (!this.closePre) { this.closePre = true; const pre = () => import('../close/Close.js').catch(() => {}); (window.requestIdleCallback || (f => setTimeout(f, 1500)))(pre); } if (!this.gv) { this.gv = { lon: -30, lat: 22, t0: performance.now(), last: performance.now(), rev: 0 }; const o0 = String(this.state.osel || ''); if (o0 && o0 !== 'none' && o0 !== 'stl' && !o0.startsWith('g:')) this.gv.fly = true; } /* the first look turns to whatever is selected, so it is never on the far side */ this.gv.t0 = performance.now(); this.gv.rev = 1; this.gArrive = this.motionOn() && !travel.on;   /* it came here itself: no second arrival */ this.gv.touch = performance.now(); this.gK = '';
    // draws only when something changes: full rate under the hand, 24 a second for the idle turn (12 on low power), once a second when still, nothing off screen
    const loop = now => {
      this.graf = 0; this.gTo = 0; if (!this.gRun) return; if (!this.gEl || !this.gEl.isConnected) { this.gStop(); this.gEl = null; return; }
      const wait = document.hidden || this.gOff ? 800 : this.gFrame(now);
      if (!wait) this.graf = requestAnimationFrame(loop); else this.gTo = setTimeout(() => { this.gTo = 0; this.graf = requestAnimationFrame(loop); }, wait);
    };
    this.gLoop = loop; this.graf = requestAnimationFrame(loop);
    try { this.gio && this.gio.disconnect(); this.gio = new IntersectionObserver(es => { this.gOff = !es[es.length - 1].isIntersecting; if (!this.gOff) this.gKick(); }); this.gio.observe(this.gEl); } catch (e) {}
  },
  gStop() { clearTimeout(this.gLostT); if (this.gLost) { this.gLost = false; this.gTried = false; }   /* the canvas that lost its picture goes; the next one starts afresh */
    if (this.closeV) { const cv = this.closeV; this.closeV = null; this.closeOn = false; this.setState && this.setState({ closeOn: false }); try { cv.dispose(); } catch (e) {} try { if (window.__apogeeClose === cv) delete window.__apogeeClose; } catch (e) {} } else if (this.closeOn) { this.closeOn = false; if (this.state && this.state.closeOn) this.setState({ closeOn: false }); } try { this.gRO && this.gRO.disconnect(); } catch (e) {} this.gRO = null; this.gSzEl = null; this.gSz = null; globeSandStop(); this.gRun = false; cancelAnimationFrame(this.graf); clearTimeout(this.gTo); this.gTo = 0; try { this.gio && this.gio.disconnect(); } catch (e) {} this.gGL?.T.forEach(t => this.gGL.gl.deleteTexture(t)); this.gGL = null; this.gTried = false; this.gCpuSig = ''; this.gm = null; this.midY = this.fRc = null; this.gR = 0; },
  // ---- the close view (src/close): a real camera over the same planet, for tilting down to the surface and for
  // watching a Starship flight up close. Opened by Shift-drag (or right-drag), by zooming past the flat globe's
  // closest, or by the focus key on a Starship flight; it hands back at the same view.
  openClose(how = {}) {
    this.needTex();
    const v = this.gv, st = this.ovEl && this.ovEl.parentElement; if (!v || !st || !this.texImg || this.closeOn || !this.gR || !this.gC) return;
    this.closeOn = true; this.setState({ closeOn: true });
    const from = { lon: v.lon, lat: v.lat, R: this.gR, cy: this.gC[1] };
    const go = C => {
      if (!this.closeOn || !this.ovEl || this.ovEl.parentElement !== st || !st.isConnected) { this.closeOn = false; return; }
      try {
        const api = {
          mode: () => this.gMode(), now: () => { const L = this.state.rpm && this.lpSel(), t = L && this.lpTime(L); return L && t != null ? Date.parse(L.l.net) + t * 1000 : Date.now(); },   // a replay has the Sun, the Moon and the stars of its own moment
          elev: this.texImg, day: () => this.img_day, night: () => this.img_night, motion: () => this.motionOn(),
          inset: () => { const r = this.panelR(); if (r) return { r, b: 0 }; const pn = this.state.rpm && st.querySelector('.rpanel'); if (!pn) return null; const a = st.getBoundingClientRect(), b = pn.getBoundingClientRect(); return { r: 0, b: Math.max(0, a.bottom - b.top + 8) }; },
          panel: () => !!this.state.rpm, asked: this.splitAsked || (this.splitAsked = {}),
          launch: () => { const L = this.lpSel(); return L ? { P: L.P, l: L.l } : null; }, time: () => { const L = this.lpSel(); return L ? this.lpTime(L) : null; },
          say: t => this.say(t), dark: () => this.rootEl.classList.contains('dk'),
          over: (pj, W0, H0, dpr) => this.gDrawOverPJ(pj, W0, H0, dpr),
          sat: tMs => { const dt = tMs || Date.now(); const o = this.orbObjs().find(x => x.id === this.state.osel) || (this.pickObj && this.pickObj.id === this.state.osel ? this.pickObj : null); if (!o || o.cat == null || !/starlink/i.test(o.name || '')) return null; return { p: this.satPos(o, dt), name: o.name }; },
          pick: (e, pj) => { if (!this.pickAt(e, pj)) this.deselect(); },
          overKey: () => [this.state.osel, this.state.shell, this.rootEl.className, (this.hiddenGroups() || []).join(',')].join('|'),
          swarm: () => { const cat = catalog(); return cat ? { cat, o: this.swOpts(Date.now(), !this.rootEl.classList.contains('dk'), 1) } : null; },
          onLeave: s2 => { st.classList.remove('gc-on'); v.lon = s2.lon; v.lat = s2.lat; v.zoom = v.zt = Math.max(1, Math.min(6, s2.R / (this.gBase || s2.R))); v.za = null; v.fly = false; v.touch = performance.now(); v.hold = !!this.lpSel(); this.closeOn = false; this.setState({ closeOn: false }); this.gK = ''; this.gKick(); },
          lite: this.closeLost || 0,
          // the device took the view's graphics memory away: open it again, lighter. After two tries stay on the globe
          lost: s2 => { const cv = this.closeV; this.closeV = null; try { delete window.__apogeeClose; } catch (e) {} this.closeOn = false; st.classList.remove('gc-on'); this.setState({ closeOn: false }); try { cv && cv.dispose(); } catch (e) {} reportBug(new Error('near view: the device took the graphics memory away'), 'near view'); this.closeLost = (this.closeLost || 0) + 1;
            const again = () => { if (document.hidden) { document.addEventListener('visibilitychange', again, { once: true }); return; } if ((this.state.tab || 'now') === 'orbit') this.openClose(s2.focus ? { ship: true, target: s2.target } : {}); };
            if (this.closeLost > 2) this.say('This device has too little graphics memory for the close view right now'); else setTimeout(again, 700); },
          done: () => { if (this.closeV) { const cv = this.closeV; this.closeV = null; try { cv.dispose(); } catch (e) {} try { if (window.__apogeeClose === cv) delete window.__apogeeClose; } catch (e) {} } },
        };
        if (this.gMode() === 'earth' && !this.img_day) this.gAux(this.gGL, 'day');
        this.closeV = new C.CloseView(st, api); this.closeV.open(from, how); try { window.__apogeeClose = this.closeV; } catch (e2) {}
      } catch (e) { console.warn(e); this.closeOn = false; this.setState({ closeOn: false }); st.classList.remove('gc-on'); }
    };
    import('../close/Close.js').then(go, () => { this.closeOn = false; this.setState({ closeOn: false }); });
  },
  /** out of the near view, back to the globe it opened from (one view first, when the screen is split) */
  leaveClose() { const cv = this.closeV; if (!this.closeOn || !cv) return; if (cv.split) cv.endSplit(cv.split.active); cv.leave(); cv.kick(); },
  // how much of the globe's stage, from its right edge, the floating panel covers (the side panel, or the replay panel in a
  // replay): measured at most every 300 ms, since layout only changes with the window or the mode
  panelR() {
    const now = performance.now(); if (this.pRc && now - this.pRc.t < 300) return this.pRc.r;
    let r = 0; const st = this.gEl && this.gEl.closest('.ostage'), root = this.rootEl;
    if (st && root && (this.rw || root.clientWidth) >= 900) { const pn = (st.parentElement || root).querySelector(this.state.rpm ? '.rpanel' : '.oside');
      if (pn && pn.offsetParent) { const a = st.getBoundingClientRect(), b = pn.getBoundingClientRect(); if (b.width && b.left > a.left + a.width * .4 && b.top < a.bottom) r = Math.max(0, a.right - b.left + 8); } }
    this.pRc = { t: now, r }; return r;
  },
  gFrame(now) {
    const cv = this.gEl, ov = this.ovEl; if (!cv || !ov || !this.tex) return 200; if (travel.busy('orbit')) return 40;   // the planet is still on its way here
    // stage separation on a Starship flight whose booster comes home: offer to watch it and the ship side by side
    { const L = !this.closeOn ? this.lpSel() : null, B = L && L.P && L.P.starship && L.P.booster, t = B ? this.lpTime(L) : null, id = B ? L.l.id : null;
      const want = B && t != null && t > B.tSep - 1 && t < B.tSep + 50 && !(this.splitAsked || {})[id] ? id : null;
      if (want !== (this.state.splitAsk || null)) this.setState({ splitAsk: want }); }
    // the near view was left behind on a page that has since gone (another tab, then back): drop it and draw the flat globe again
    if (this.closeOn && this.closeV && this.closeV.host && !this.closeV.host.isConnected) { const s2 = this.closeV; this.closeV = null; this.closeOn = false; try { s2.dispose(); } catch (e) {} if (this.gv) { this.gv.lon = s2.lon.x; this.gv.lat = s2.lat.x; } this.setState({ closeOn: false }); this.gK = ''; }
    if (this.closeOn && this.closeV && this.closeV.fadeIn >= 1 && !this.closeV.leaving) return 400; // the close view covers it
    const v = this.gv, dt = Math.min(.1, (now - v.last) / 1000); v.last = now;
    // the canvas's size from a resize observer: reading it here would force the page's style and layout again mid-frame
    if (this.gSzEl !== cv) { this.gSzEl = cv; this.gSz = null; try { this.gRO && this.gRO.disconnect(); this.gRO = new ResizeObserver(es => { const r = es[es.length - 1].contentRect; this.gSz = [Math.round(r.width), Math.round(r.height)]; }); this.gRO.observe(cv); } catch (e) { this.gRO = null; } }
    const W0 = this.gSz ? this.gSz[0] : cv.clientWidth, H0 = this.gSz ? this.gSz[1] : cv.clientHeight; if (!W0 || !H0) return 250;
    const dpr = Math.min(this.lowPower() ? 1.25 : 2, window.devicePixelRatio || 1), motion = this.motionOn(), idle = now - v.touch > 8000 && motion && !v.drag && !v.pinch;
    // zoom eases toward its target, keeping the point under the cursor (or the fingers) where it is
    const pR = this.panelR(), Wv = W0 - pR;   // the side panel floats over the globe on a wide window: centre and size the globe in what it leaves
    const wideZ = Wv >= 640, baseR = Math.min(Wv * (wideZ ? .36 : .42), H0 * .4); v.zoom = v.zoom || 1; v.zt = v.zt || 1;
    const wideM = (this.rw || this.rootEl.clientWidth) >= 900, yT = this.midTo(H0, wideM), yN = this.midY; this.midY = yN == null || !motion || this.midNow || v.zt == null ? yT : Math.abs(yT - yN) < .4 ? yT : yN + (yT - yN) * (1 - Math.exp(-dt * 7)); this.midNow = false; const midding = this.midY !== yT, mid = this.gMid(W0, H0, Wv), zooming = this.gZoomStep(dt, baseR, mid);
    // arrival: one scan across the face (2.1 s), then the craft fade in
    if (v.rev < 1) v.rev = 1;
    // follow the chosen craft, fly to a newly chosen one, or turn slowly eastward when left alone
    const sel = this.orbObjs().find(o => o.id === this.state.osel), t = Date.now();
    let busy = v.rev < 1 || v.drag || v.pinch || zooming || midding; const hand = !!(v.drag || v.pinch || zooming || midding || v.fly);
    const LP = this.lpSel();
    if (LP && this.lpFly) { this.lpFly = false; v.fly = v.hold = true; v.zt = Math.max(v.zt || 1, 1.9); v.za = null; v.touch = performance.now(); }
    if (LP && idle) v.hold = true;
    if (LP && (this.state.follow || v.fly || v.hold)) {   // a flight on the globe is held in the middle from the start; a drag lets go of it, and left alone the view settles back on it
      const tv = Math.max(0, Math.min(LP.P.tEnd, this.lpTime(LP))), p = LP.P.at(tv).p, la = Math.asin(p[2] / Math.hypot(...p)) * 180 / Math.PI, lo = Math.atan2(p[1], p[0]) * 180 / Math.PI; let dl = ((lo - v.lon + 540) % 360) - 180; const k = 1 - Math.exp(-dt * (v.fly ? 3.2 : this.state.follow ? 6 : 2)); v.lon += dl * k; v.lat += (Math.max(-70, Math.min(70, la)) - v.lat) * k; if (Math.abs(dl) < .05 && Math.abs(la - v.lat) < .05 && v.fly) { v.fly = false; v.hold = true; } busy = true; }
    else if (sel && (this.state.follow || v.fly)) { const p = this.satPos(sel, t), la = Math.asin(p[2] / Math.hypot(...p)) * 180 / Math.PI, lo = Math.atan2(p[1], p[0]) * 180 / Math.PI; let dl = ((lo - v.lon + 540) % 360) - 180; const k = 1 - Math.exp(-dt * (v.fly ? 3.2 : 6)); v.lon += dl * k; v.lat += (Math.max(-70, Math.min(70, la)) - v.lat) * k; if (Math.abs(dl) < .05 && v.fly) v.fly = false; busy = true; }
    else if (idle) { v.lon -= 1.6 * dt / v.zoom; busy = true; }
    const sweepT = motion && idle ? (now / 1000 % 24) / 24 : -1;
    // a new material paints in behind a green meridian, left limb to right (1.1 s); Earth waits for its imagery
    const MI = { ixora: 0, earth: 1, graphite: 2 }, want = this.gMode(), gm = this.gm || (this.gm = { cur: want, prev: want, t0: 0, mx: 1 });
    const canGo = want !== 'earth' || !this.gGL || (this.gGL.has && this.gGL.has.day);
    if (want === 'earth' && this.gGL) this.gAux(this.gGL, 'day'); travel.skin(want);
    // a picture that comes late fades in; one that comes while the globe is still out of sight is simply there
    const soft = k => { const g = this.gGL; if (!g || !g.has[k]) return 0; const a = g.at ||= {}; a[k] ??= motion && !travel.hidden('orbit') ? now : -1e6; const x = Math.min(1, (now - a[k]) / 700); return x * x * (3 - 2 * x); }, hasD = soft('day'), hasN = soft('night'); if (hasD % 1 || hasN % 1) busy = true;
    const fxK = 4;
    if (want !== gm.cur && canGo) {
      // a new pick while particles are still in the air: steer them to it, never restart
      if (this.ga && motion) { const g0 = this.ga, r0 = g0.rt0 ? Math.min(1, (now - g0.rt0) / 450) : 1; g0.mdT = r0 < 1 ? g0.mdT : g0.md1; g0.md1 = want; g0.rt0 = now; gm.cur = want; globeSandSteer(); }
      else { gm.prev = gm.cur; gm.cur = want; this.ga = motion && this.gGL && this.gGL.P ? (st2 => ({ kind: fxK, t0: now, md0: gm.prev, md1: want, style: st2, spread: st2 ? .35 : 1.1, dur: st2 ? 2.2 : 3.2 }))(String(this.props.grain || '01').startsWith('02') ? 1 : 0) : null; globeSand(this.ga, this.lowPower()); }
    }
    let ga = this.ga, tt = 0; if (ga) { tt = (now - ga.t0) / 1000; if (tt > ga.spread + .22 + ga.dur + .75 && (!ga.rt0 || now - ga.rt0 > 520)) { this.ga = ga = null; } else busy = true; }
    gm.mx = 1;
    // draw at most 30 a second while anything moves, else once a second (the craft move about 4 degrees a minute)
    const passive = this.lowPower() ? 83 : 41, toSec = 1010 - t % 1000;
    const inAir = LP && motion && this.lpS == null && (tl => tl > 0 && tl < LP.P.tEnd)(this.lpTime(LP)); if (inAir) busy = true;   // a rocket in flight moves less than a pixel a second here: at one frame a second that shows as steps
    const key = [W0, H0, this.midY.toFixed(1), this.rootEl.className.replace(' on-way', ''), Math.round(v.lon * 50 * v.zoom), Math.round(v.lat * 50 * v.zoom), inAir ? Math.floor(t / passive) : '', v.zoom.toFixed(4), v.rev.toFixed(3), this.state.osel, this.state.shell, Math.floor(t / 1000), this.lpS == null ? '' : this.lpS.toFixed(2), sweepT < 0 ? -1 : Math.round(sweepT * 600), gm.cur, hasD.toFixed(3), hasN.toFixed(3), ga ? tt.toFixed(3) : -1].join('|');
    if (key === this.gK) return busy || ga ? (hand || ga ? 0 : passive) : toSec;
    if (busy && !ga && !hand && this.lpS == null && now - (this.gLast || 0) < passive - 4) return passive - (now - (this.gLast || 0)); this.gK = key; this.gLast = now;
    // in a replay the globe is centred in what the replay panel leaves free
    const br = ga && ga.kind === 4 ? .02 * Math.sin(Math.PI * Math.min(1, Math.max(0, (tt - (ga.spread + .22 + ga.dur - .15)) / .6))) : 0;
    const W = Math.round(W0 * dpr), H = Math.round(H0 * dpr), R0 = baseR * v.zoom * (1 + br), [cx0, cy0] = mid, R = R0 * dpr; this.gR = R0; this.gBase = baseR; this.gC = mid;
    const B = this.gBasis(), dark = gm.cur !== 'ixora';
    const Lv = [-.55, .62, .56], ll = Math.hypot(...Lv), Lw = [0, 1, 2].map(i => (Lv[0] * B.E[i] + Lv[1] * B.N[i] + Lv[2] * B.C[i]) / ll);
    const dd = new Date(t), doy = (t - Date.UTC(dd.getUTCFullYear(), 0, 0)) / 864e5, rr = Math.PI / 180, dec = 23.44 * Math.sin(2 * Math.PI * (284 + doy) / 365) * rr, sLon = -((dd.getUTCHours() + dd.getUTCMinutes() / 60) - 12) * 15 * rr, S = [Math.cos(dec) * Math.cos(sLon), Math.cos(dec) * Math.sin(sLon), Math.sin(dec)];
    if (this.gLost) return toSec;   // waiting for the GPU to come back; the canvas can't be drawn on meanwhile
    if (!this.gTried && this.texImg) { this.gTried = true; this.gGL = this.gInit(cv); this.gNoGL = !this.gGL; /* waits for the relief texture: trying without it fell back to the CPU for good */ if (this.gArrive && this.gGL && this.gGL.P) { this.ga = ga = { kind: 0, t0: now, md0: gm.cur, md1: gm.cur, spread: .9, dur: 1.6 }; tt = 0; globeSand(ga, this.lowPower()); } this.gArrive = false; }
    if (!this.gTried) { this.gK = ''; return 150; }   // the relief texture is still on its way: look again shortly
    const G = this.gGL;
    if (G) {
      const gl = G.gl; if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniformMatrix3fv(G.U.M, false, [...B.E, ...B.N, ...B.C]); gl.uniform3fv(G.U.S, S); gl.uniform3fv(G.U.Lw, Lw); const lightPg = this.rootEl.classList.contains('dk') ? 0 : 1; gl.useProgram(G.pr); gl.uniform1i(G.U.md0, MI[ga ? ga.md0 : gm.cur]); gl.uniform1i(G.U.md1, MI[ga ? ga.md1 : gm.cur]); { const S5 = x => { x = Math.max(0, Math.min(1, x)); return x * x * x * (x * (x * 6 - 15) + 10); }; this.gRt = ga && ga.rt0 ? S5((now - ga.rt0) / 450) : 1; gl.uniform1f(G.U.rt, this.gRt); gl.uniform1i(G.U.mdT, MI[ga && ga.mdT ? ga.mdT : ga ? ga.md1 : gm.cur]); } gl.uniform1i(G.U.kind, ga ? ga.kind : -1); gl.uniform1f(G.U.tt, tt); gl.uniform1f(G.U.spread, ga ? ga.spread : 1); gl.uniform1f(G.U.dur, ga ? ga.dur : 1); gl.uniform1f(G.U.lightPg, lightPg); { const cl = x => Math.min(1, Math.max(0, x)), tr = ga && ga.kind === 4, s2 = tr && ga.style ? 1 : 0, T2 = ga ? ga.spread + .22 + ga.dur + .4 : 1;
        const tB = ga ? .11 + ga.spread * .5 + .15 * ga.dur : 0, tL = ga ? .11 + ga.spread * .5 + .92 * ga.dur : 0;
        const dm = !tr ? 0 : s2 ? (lightPg ? .14 : .3) * cl((tt - tB + .05) / .15) * (1 - cl((tt - tL) / .5)) : (lightPg ? .32 : .38) * cl(tt / .8) * (1 - cl((tt - (T2 - 1.1)) / 1.1));
        this.gBP = tr && !s2 ? -1.8 + 3.6 * cl(tt / (ga.spread + ga.dur)) : -9;
        gl.uniform1f(G.U.dim, dm); gl.uniform1f(G.U.sty, s2); gl.uniform1f(G.U.liftAt, s2 ? .15 : 0); gl.uniform1f(G.U.bPos, this.gBP);
        gl.uniform1f(G.U.fl, s2 ? Math.exp(-Math.pow((tt - tB) / .09, 2)) : 0); gl.uniform1f(G.U.pul, s2 && tt > tL ? Math.min(1, (tt - tL) / .8) : -1); } gl.uniform1f(G.U.hasD, hasD); gl.uniform1f(G.U.hasN, hasN); gl.uniform1f(G.U.R, R);
      gl.uniform1f(G.U.swL, (sweepT < 0 ? 0 : sweepT * 2 * Math.PI - Math.PI)); gl.uniform1f(G.U.swA, sweepT < 0 ? 0 : 1); gl.uniform2f(G.U.C, cx0 * dpr, (H0 - cy0) * dpr); gl.drawArrays(gl.TRIANGLES, 0, 3);
      { const cat = catalog(); if (cat && (G.sw !== false || G.swCat !== cat)) { if (!G.sw || G.swCat !== cat) { G.sw = makeSwarm(gl, cat) || false; G.swCat = cat; }
        if (G.sw) { const so = this.orbObjs().find(o => o.id === this.state.osel), T3 = ga ? ga.spread + .22 + ga.dur : 0;
          G.sw.draw({ M: [...B.E, ...B.N, ...B.C], C: [cx0 * dpr, (H0 - cy0) * dpr], VP: [W, H], R, dpr, ...this.swOpts(t, !!lightPg, ga ? Math.max(0, Math.min(1, (tt - T3) / .6)) : 1) });
          gl.useProgram(G.pr); } } }
      if (ga && G.P) {
        const P = G.P, Ax = [0, 1, 2].map(i => B.N[i] * Math.cos(.42) + B.E[i] * Math.sin(.42));
        gl.useProgram(P.pr); gl.bindVertexArray(P.vao); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, lightPg ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE);
        gl.uniformMatrix3fv(P.U.M, false, [...B.E, ...B.N, ...B.C]); gl.uniform2f(P.U.C, cx0 * dpr, (H0 - cy0) * dpr); gl.uniform2f(P.U.VP, W, H); gl.uniform3fv(P.U.Ax, Ax);
        gl.uniform1f(P.U.R, R); gl.uniform1f(P.U.dpr, dpr); gl.uniform1f(P.U.tt, tt); gl.uniform1f(P.U.spread, ga.spread); gl.uniform1f(P.U.dur, ga.dur); gl.uniform1f(P.U.hasD, G.has.day ? 1 : 0); gl.uniform1f(P.U.lightPg, lightPg);
        gl.uniform1f(P.U.nK, 26000 / P.N); gl.uniform1f(P.U.style, ga.style ? 1 : 0); gl.uniform1f(P.U.bPos, this.gBP); gl.uniform1i(P.U.kind, ga.kind); gl.uniform1i(P.U.md0, MI[ga.md0]); gl.uniform1i(P.U.md1, MI[ga.md1]); gl.uniform1f(P.U.rt, this.gRt); gl.uniform1i(P.U.mdT, MI[ga.mdT || ga.md1]);
        // first the light the grains throw onto the page, very soft; then the grains themselves
        gl.uniform1f(P.U.caus, 1); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, P.N); gl.uniform1f(P.U.caus, 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, P.N); gl.disable(gl.BLEND); gl.bindVertexArray(null); gl.useProgram(G.pr);
      }
    } else if (!busy || !this.gCpuSig) {
      // no WebGL: the same planet drawn on the CPU, redrawn once the view settles
      const S2 = Math.round(R * 2), sig = [S2, Math.round(v.lon * 4), Math.round(v.lat * 4), dark, Math.round(cx0), Math.round(cy0)].join('|');
      if (sig !== this.gCpuSig) { this.gCpuSig = sig; const px = this.limbPx(this.tex, this.TW, this.TH, S2, S2, { lat: v.lat, lon: v.lon, t, dark, rF: .5, top: 0, padY: .5, relief: 9, s: dpr }).px; let c = cv._cpu || cv, x = c.getContext('2d'); if (!x) { c = cv._cpu = document.createElement('canvas'); c.className = cv.className; c.setAttribute('aria-hidden', 'true'); c.style.cssText = cv.style.cssText; cv.before(c); cv.style.visibility = 'hidden'; x = c.getContext('2d'); }   /* a canvas that once had WebGL gives no other picture */
        if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } x.clearRect(0, 0, W, H); const tmp = document.createElement('canvas'); tmp.width = S2; tmp.height = S2; tmp.getContext('2d').putImageData(new ImageData(px, S2, S2), 0, 0); x.drawImage(tmp, Math.round(cx0 * dpr - S2 / 2), Math.round(cy0 * dpr - S2 / 2)); }
    }
    if (!this.closeOn) this.gDrawOver(ov, W0, H0, dpr, cx0, cy0, R0, B, t, sel, dark, ga && ga.kind === 0 ? .6 + .4 * Math.max(0, Math.min(1, (tt - ga.spread - ga.dur) / .5)) : 1);
    if (gm.cur !== 'earth' || !G || hasD === 1) travel.drawn('orbit');   // the planet that came here as Earth stays until this one is Earth too
    return hand || ga ? 0 : busy ? passive : toSec;
  },
  // what the swarm shows right now: the chosen craft, a focused group or Starlink shell, hidden groups
  swOpts(t, light, show) {
    const so = this.orbObjs().find(o => o.id === this.state.osel);
    if (this.state.rpm) show = 0;   // a replay shows the flight, not the sky's other traffic
    return { tMs: t, gmst: realGmst(t), light, sel: so && so.cat != null ? so.cat : -1, hov: -1, show, only: (() => { const d = this.groupDefs().find(x => x[0] === (this.state.osel === 'stl' ? 'g:starlink' : this.state.osel)); return d ? d[2] : null; })(), hide: this.hiddenGroups(), shell: this.state.osel === 'stl' ? this.state.shell : -1, lift: this.state.osel === 'stl' && this.state.shell < 0 ? 1.15 : 2, hidIdx: this.orbObjs().filter(o => o.cat != null && this.isHidden(o.id)).map(o => o.cat).slice(0, 4) };
  },
  // the overlay for the tilted globe: the same craft, orbits and wakes, placed by its perspective camera (pj: world point -> [x, y, seen])
  gDrawOverPJ(pj, W0, H0, dpr) {
    const ov = this.ovEl; if (!ov) return; const t = Date.now(), sel = this.orbObjs().find(o => o.id === this.state.osel), dark = (this.gm ? this.gm.cur : this.gMode()) !== 'ixora';
    this.gDrawOver(ov, W0, H0, dpr, 0, 0, 1, null, t, sel, dark, 1, pj);
  },
  gDrawOver(ov, W0, H0, dpr, cx, cy, R, B, t, sel, dark, rev, pj) {
    const W = Math.round(W0 * dpr), H = Math.round(H0 * dpr); if (ov.width !== W || ov.height !== H) { ov.width = W; ov.height = H; }
    const g = ov.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const show = Math.max(0, Math.min(1, (rev - .6) / .4)); if (!show) return; g.globalAlpha = show;
    const P = pj || (w => { const x = w[0] * B.E[0] + w[1] * B.E[1] + w[2] * B.E[2], y = w[0] * B.N[0] + w[1] * B.N[1] + w[2] * B.N[2], z = w[0] * B.C[0] + w[1] * B.C[1] + w[2] * B.C[2]; return [cx + x * R, cy - y * R, z >= 0 || x * x + y * y > 1]; });
    const ink = dark ? '236,232,223' : '29,32,33';
    const rpm = !!this.state.rpm, OB = rpm ? [] : this.orbObjs().filter(o => !this.isHidden(o.id)); if (sel && (rpm || this.isHidden(sel.id))) sel = null;
    // Starlink: a faint shell of points
    g.fillStyle = 'rgba(' + ink + ',' + (dark ? .42 : .38) + ')';
    if (!catalog() && !rpm) for (const s of this.SL) { const p = P(this.satPos(s, t)); if (p[2]) { g.beginPath(); g.arc(p[0], p[1], .9, 0, 6.283); g.fill(); } }
    // each station's orbit plane as a hairline loop; hidden where the planet is in front
    for (const o of OB) {
      const on = sel && o.id === sel.id; g.strokeStyle = 'rgba(' + (on ? o.col : ink) + ',' + (on ? .55 : .2) + ')'; g.lineWidth = on ? 1 : .8; g.beginPath(); let pen = false;
      for (let k = 0; k <= 180; k++) { const p = P(this.inertialPos(o, t, k / 180 * 2 * Math.PI)); if (p[2]) { pen ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); pen = true; } else pen = false; }
      g.stroke();
    }
    // the chosen shell's (or group's) orbital planes as faint hairline rings, so its lattice reads
    { const pl = this.planes(t); if (pl.length) {
      const th = realGmst(t), ct = Math.cos(th), st2 = Math.sin(th), col = pl.sl ? (dark ? '158,189,250' : '51,82,148') : ink;
      g.strokeStyle = 'rgba(' + col + ',' + (dark ? .2 : .17) + ')'; g.lineWidth = .7; g.beginPath();
      for (const q of pl) { const cW = Math.cos(q.W), sW = Math.sin(q.W), ci = Math.cos(q.i), si = Math.sin(q.i); let pen = false;
        for (let k = 0; k <= 96; k++) { const u = k / 96 * 6.2832, cu = Math.cos(u), su = Math.sin(u), X = (cW * cu - sW * ci * su) * q.a, Y = (sW * cu + cW * ci * su) * q.a, Z = si * su * q.a;
          const pp = P([X * ct + Y * st2, -X * st2 + Y * ct, Z]); if (pp[2]) { pen ? g.lineTo(pp[0], pp[1]) : g.moveTo(pp[0], pp[1]); pen = true; } else pen = false; } }
      g.stroke(); } }
    if (sel) {
      // the wake: the last 40 minutes as a seam that thins and cools, mint at the craft through pearl to lilac
      const mins = 40; let prev = null;
      for (let k = mins * 2; k >= 0; k--) { const p = P(this.satPos(sel, t - k * 30e3)); if (prev && p[2] && prev[2]) { const a = 1 - k / (mins * 2), c = a > .6 ? '127,232,170' : a > .3 ? '236,232,223' : '196,182,236'; g.strokeStyle = 'rgba(' + c + ',' + (.25 + .7 * a).toFixed(2) + ')'; g.lineWidth = .8 + 2.2 * a; g.lineCap = 'round'; g.beginPath(); g.moveTo(prev[0], prev[1]); g.lineTo(p[0], p[1]); g.stroke(); } prev = p; }
      // the path ahead: a bead every minute for one loop, fading as the prediction ages; a mark every ten minutes
      const n = Math.round(sel.P);
      for (let k = 1; k <= n; k++) { const p = P(this.satPos(sel, t + k * 60e3)); if (!p[2]) continue; const a = (1 - k / n) * .8 + .1; g.fillStyle = 'rgba(' + ink + ',' + a.toFixed(2) + ')'; g.beginPath(); g.arc(p[0], p[1], k % 10 ? 1.1 : 2, 0, 6.283); g.fill(); if (!(k % 10) && k <= 40) { g.font = '500 10px "Red Hat Mono",monospace'; g.fillStyle = 'rgba(' + ink + ',' + (a * .9).toFixed(2) + ')'; g.fillText('+' + k, p[0] + 5, p[1] - 4); } }
      // a drop line to the ground beneath it
      const w = this.satPos(sel, t), hw = Math.hypot(...w), gp = P(w.map(x => x / hw)), cp = P(w);
      if (cp[2] && gp[2]) { g.strokeStyle = 'rgba(' + sel.col + ',.6)'; g.lineWidth = 1; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(cp[0], cp[1]); g.lineTo(gp[0], gp[1]); g.stroke(); g.setLineDash([]); g.fillStyle = 'rgba(' + sel.col + ',.9)'; g.beginPath(); g.arc(gp[0], gp[1], 1.6, 0, 6.283); g.fill(); }
    }
    { const LP = this.lpSel(); if (LP && !pj) this.gDrawLaunch(g, P, LP, ink, dark, t); }
    // the craft: pearl beads with a charge of their own colour; the chosen one larger, with its name
    for (const o of OB) {
      const p = P(this.satPos(o, t)); if (!p[2]) continue; const on = sel && o.id === sel.id, r0 = on ? 5.5 : 3.6;
      const glow = g.createRadialGradient(p[0], p[1], 0, p[0], p[1], r0 * 3.4); glow.addColorStop(0, 'rgba(' + o.col + ',.55)'); glow.addColorStop(1, 'rgba(' + o.col + ',0)'); g.fillStyle = glow; g.beginPath(); g.arc(p[0], p[1], r0 * 3.4, 0, 6.283); g.fill();
      const bd = g.createRadialGradient(p[0] - r0 * .35, p[1] - r0 * .4, .3, p[0], p[1], r0); bd.addColorStop(0, '#ffffff'); bd.addColorStop(.6, '#ece8df'); bd.addColorStop(1, '#cfc7dc'); g.fillStyle = bd; g.beginPath(); g.arc(p[0], p[1], r0, 0, 6.283); g.fill();
      g.strokeStyle = 'rgba(' + o.col + ',1)'; g.lineWidth = on ? 2 : 1.4; g.stroke();
      g.font = (on ? '600 ' : '500 ') + '11px "Red Hat Mono",monospace'; g.fillStyle = 'rgba(' + ink + ',' + (on ? .95 : .7) + ')'; g.fillText(o.name.toUpperCase(), p[0] + r0 + 6, p[1] + 4);
    }
    g.globalAlpha = 1;
  },
  // a launch on the globe: the ground track dotted, the climb as a seam (flown part lit, cooling with age), beads ahead,
  // the booster's arc home, the flight-plan events, and the rocket where the drum points; all estimated, labelled so
  gDrawLaunch(g, P, LP, ink, dark, t) {
    const PP = LP.P, l = LP.l, tv = this.lpTime(LP), end = PP.tEnd, real = (t - Date.parse(l.net)) / 1000, met = real > end + 60 && this.lpS != null ? tv : real; // a past flight being replayed: flown is what the drum has reached
    const samp = [], step = x => x < PP.tS ? 10 : 30; for (let x = 0; x <= end; x += step(x)) samp.push(x); if (samp[samp.length - 1] !== end) samp.push(end);
    const pts = samp.map(x => { const a = PP.at(x), h = Math.hypot(...a.p); return { t: x, s: P(a.p), gr: P(a.p.map(c => c / h)) }; });
    // the ground track, dotted, very faint
    g.fillStyle = 'rgba(' + ink + ',' + (dark ? .26 : .22) + ')';
    for (let i = 0; i < pts.length; i += pts[i].t < PP.tS ? 3 : 2) { const q = pts[i].gr; if (q[2]) { g.beginPath(); g.arc(q[0], q[1], .8, 0, 6.283); g.fill(); } }
    // the flight: flown part as a seam that cools with age (mint at the live end, pearl, lilac); ahead, beads fading with time
    const live = Math.max(0, Math.min(end, met)); g.lineCap = 'round';
    for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; if (!a.s[2] || !b.s[2]) continue;
      if (b.t <= live + 1e-6 && met > 0) { const age = (live - b.t) / Math.max(60, live), k = 1 - Math.min(1, age), c = k > .6 ? '127,232,170' : k > .3 ? '236,232,223' : '196,182,236';
        g.strokeStyle = 'rgba(' + c + ',' + (.3 + .65 * k).toFixed(2) + ')'; g.lineWidth = .9 + 2.1 * k; g.beginPath(); g.moveTo(a.s[0], a.s[1]); g.lineTo(b.s[0], b.s[1]); g.stroke(); }
      else { g.strokeStyle = 'rgba(' + ink + ',' + (dark ? .22 : .18) + ')'; g.lineWidth = .8; g.beginPath(); g.moveTo(a.s[0], a.s[1]); g.lineTo(b.s[0], b.s[1]); g.stroke(); } }
    for (const q of pts) { if (q.t <= live || !q.s[2] || (q.t < PP.tS ? q.t % 30 : q.t % 60)) continue; const a = .75 - .6 * Math.min(1, (q.t - live) / Math.max(600, end)); g.fillStyle = 'rgba(' + ink + ',' + a.toFixed(2) + ')'; g.beginPath(); g.arc(q.s[0], q.s[1], 1.1, 0, 6.283); g.fill(); }
    // the booster's way home: a fainter hairline to its landing mark
    const B = PP.booster, boxes = [];
    const label = (x, y, txt, a, strong) => { g.font = (strong ? '600 ' : '500 ') + '10px "Red Hat Mono",monospace'; const w = g.measureText(txt).width + 10; if (boxes.some(b => x < b[0] + b[2] && b[0] < x + w && Math.abs(y - b[1]) < 13)) return false; boxes.push([x, y, w]); g.fillStyle = 'rgba(' + ink + ',' + a + ')'; g.fillText(txt, x + 6, y + 3.5); return true; };
    if (B) { let prev = null; for (let x = B.tSep; x <= B.tLand + 1e-6; x += (B.tLand - B.tSep) / 40) { const a = B.at(x), q = P(a.p); if (prev && prev[2] && q[2]) { const fl = met > 0 && x <= met; g.strokeStyle = fl ? 'rgba(127,232,170,.55)' : 'rgba(' + ink + ',' + (dark ? .3 : .26) + ')'; g.lineWidth = fl ? 1.4 : .8; g.setLineDash(fl ? [] : [3, 3]); g.beginPath(); g.moveTo(prev[0], prev[1]); g.lineTo(q[0], q[1]); g.stroke(); } prev = q; }
      g.setLineDash([]); const lm = P(B.ground); if (lm[2]) { g.strokeStyle = 'rgba(' + ink + ',.6)'; g.lineWidth = 1; g.beginPath(); g.arc(lm[0], lm[1], 3.2, 0, 6.283); g.stroke(); } }
    // the pad: an engraved ring with the site
    const pd = P(PP.pad); if (pd[2]) { g.strokeStyle = 'rgba(' + ink + ',.75)'; g.lineWidth = 1.2; g.beginPath(); g.arc(pd[0], pd[1], 4.5, 0, 6.283); g.stroke(); g.lineWidth = .8; g.beginPath(); g.arc(pd[0], pd[1], 7.5, 0, 6.283); g.stroke(); label(pd[0] + 6, pd[1] + 12, (l.pad && l.pad.length < 18 ? l.pad : (l.site || '').split(',')[0]).toUpperCase(), .7, false); }
    // keep the rocket's own label clear: reserve its place before the events take theirs
    { const tb0 = Math.max(0, Math.min(end, tv)), q = P(PP.at(tb0).p); if (q[2]) { g.font = '600 11px "Red Hat Mono",monospace'; boxes.push([q[0] + 5, q[1], g.measureText((l.mission || l.rocket || '').toUpperCase()).width + 14]); } }
    // the flight plan's events along the path (and on the booster's arc), the one at the drum's time lit
    for (const m of PP.marks) { const on = Math.abs(m.t - tv) < 4, a = m.booster && B ? B.at(m.t) : PP.at(m.t), q = P(a.p); if (!q[2]) continue;
      g.fillStyle = on ? '#3fe08a' : 'rgba(' + ink + ',' + (m.t <= live && met > 0 ? .7 : .5) + ')'; g.beginPath(); g.arc(q[0], q[1], on ? 3 : 2, 0, 6.283); g.fill();
      label(q[0] + 2, q[1] - 6, m.name.toUpperCase(), on ? .95 : .55, on); }
    // the rocket at the drum's time (on the pad before liftoff), with a drop line to the ground
    const tb = Math.max(0, Math.min(end, tv)), ra = PP.at(tb), rp = P(ra.p), hr = Math.hypot(...ra.p), gp = P(ra.p.map(c => c / hr));
    if (rp[2]) { const col = met > 0 && met < end + 60 ? '63,224,138' : '184,166,224', r0 = 5.5;
      if (gp[2] && tb > 0) { g.strokeStyle = 'rgba(' + col + ',.6)'; g.lineWidth = 1; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(rp[0], rp[1]); g.lineTo(gp[0], gp[1]); g.stroke(); g.setLineDash([]); }
      const glow = g.createRadialGradient(rp[0], rp[1], 0, rp[0], rp[1], r0 * 3.6); glow.addColorStop(0, 'rgba(' + col + ',.6)'); glow.addColorStop(1, 'rgba(' + col + ',0)'); g.fillStyle = glow; g.beginPath(); g.arc(rp[0], rp[1], r0 * 3.6, 0, 6.283); g.fill();
      const bd = g.createRadialGradient(rp[0] - r0 * .35, rp[1] - r0 * .4, .3, rp[0], rp[1], r0); bd.addColorStop(0, '#ffffff'); bd.addColorStop(.6, '#ece8df'); bd.addColorStop(1, '#cfc7dc'); g.fillStyle = bd; g.beginPath(); g.arc(rp[0], rp[1], r0, 0, 6.283); g.fill(); g.strokeStyle = 'rgba(' + col + ',1)'; g.lineWidth = 2; g.stroke();
      g.font = '600 11px "Red Hat Mono",monospace'; g.fillStyle = 'rgba(' + ink + ',.95)'; g.fillText((l.mission || l.rocket || '').toUpperCase(), rp[0] + r0 + 6, rp[1] + 4); }
  },
  // the panel for a launch chosen on the globe
  lpOd(L) {
    const l = L.l, P = L.P, t0 = Date.parse(l.net), dtS = (t0 - Date.now()) / 1000, d = new Date(t0), b = (l.boosters || [])[0];
    const old = Date.now() - t0 > 300 * 86400e3, when = (new Date().toDateString() === d.toDateString() ? 'today' : d.toLocaleDateString('en', old ? { day: 'numeric', month: 'short', year: 'numeric' } : { weekday: 'short', day: 'numeric', month: 'short' }));
    const done = ['Success', 'Failure', 'Partial Failure'].includes(l.status), vp = exP.vehicle(l), rk = (l.rocket || '').replace(/ Block \d+$/, '');
    return { name: l.mission || l.rocket, kind: 'Launch · ' + (l.rocket || ''), launch: l,
      facts: [{ k: 'Liftoff', v: this.p2(d.getHours()) + ':' + this.p2(d.getMinutes()), u: when }, { k: 'Orbit', v: l.orbit || '—', u: '' }, { k: 'Tilt', v: P.inc.toFixed(1), u: P.measured ? '°' : '° est.' }, { k: 'Booster', v: b ? b.serial || '—' : '—', u: b && b.landing && b.landing.attempt ? (b.landing.whereAbbr || '') : '' }],
      over: l.flown ? l.flown.story + ' Events as flown, the path between them estimated.' : ['Failure', 'Partial Failure'].includes(l.status) ? 'This flight did not go to plan. The path shows the plan, not what happened.' : l.typical ? 'Path and events from a typical ' + rk + ' flight (this one’s plan was not published) · ' + P.why : P.measured ? 'Path from the measured orbit' : 'Path estimated from the flight plan · ' + P.why, hasChips: false, chips: [], chipTitle: '',
      passCut: l.status === 'Hold' ? 'amb' : dtS < 0 && dtS > -P.tEnd - 60 ? 'lit' : 'pearl', passT: dtS > 0 ? 'Liftoff in ' + this.inStr(dtS) + '.' : dtS > -P.tEnd ? 'In flight.' : done ? ({ Success: 'Flew successfully', Failure: 'Failed', 'Partial Failure': 'Partial failure' })[l.status] + ' · ' + when + '.' : 'Flight plan complete.',
      passD: dtS > -P.tEnd ? 'Drag the drum to move the rocket along its path, or play the plan.' : 'Press play on the drum to replay the flight, or drag it.',
      passAct: l.archived ? (vp ? () => this.navGo({ tab: 'explore', path: vp }, 'In orbit') : null) : () => { try { history.replaceState(null, '', '#launch/' + l.id); } catch (e) {} this.setState({ tab: 'launches' }); }, passBtn: l.archived ? rk : 'Details',
      onTime: s => { if (!this.state.rpm) this.lpSetT(s, t0); }, rpTime: s => this.lpSetT(s, t0), onReplay: s => this.enterRp(s), start: this.lpS == null ? null : this.lpS };
  },
};
