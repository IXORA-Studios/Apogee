// The one light: where it is, the switches it lights, the prism scroll bar.
// Mixed into Logic (logic.js): `this` is the app.
import { readWatch } from '../sky/launches';
import { settings as sndS, haptic, uiSound } from '../sound/engine';
import { reportsOn } from '../report';

export default {
  // ---- the one light ----
  rel(e) { const r = this.rootEl.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; },
  measure() {
    const root = this.rootEl; if (!root) return; const r = root.getBoundingClientRect(); this.rw = r.width; this.rh = r.height;
    this.lit = Array.from(root.querySelectorAll('[data-lit]')).map(el => { const b = el.getBoundingClientRect(); return { el, x: b.left - r.left + b.width / 2, y: b.top - r.top + b.height / 2, k: el._lk || '' }; });
    for (const key in this.swEl) { const c = this.swEl[key]; if (c && c.isConnected) { const b = c.getBoundingClientRect(); this.sw[key] = this.sw[key] || {}; this.sw[key].cx = b.left - r.left + b.width / 2; this.sw[key].cy = b.top - r.top + b.height / 2; this.sw[key].sk = ''; } }
    this.barOff = null;   // the scroll bar's place, measured again with everything else
    // and the scroller's metrics, so the bar's frame reads none (a scroll, a resize or a new render measures again)
    { const sc = this.scEl(), c = this.barEl; this.scM = sc && c && c.parentElement ? { sc, H: c.parentElement.clientHeight, VH: sc.clientHeight, SH: sc.scrollHeight, st: sc.scrollTop } : null; }
    this.mDirty = false; this.mAt = performance.now();
  },
  shade(p, q = 100) {
    let sx = (p.x - this.L.x) / this.lz, sy = (p.y - this.L.y) / this.lz; const m = Math.hypot(sx, sy);
    if (m > 1.8) { sx *= 1.8 / m; sy *= 1.8 / m; }
    const hm = Math.min(1, m * 1.4) / (m || 1), f = x => (Math.round(x * q) / q).toFixed(2), v = [f(sx), f(sy), f(-sx * hm), f(-sy * hm)], k = v.join();
    if (k === p.el._lk) return; p.el._lk = k;
    const st = p.el.style; st.setProperty('--sx', v[0]); st.setProperty('--sy', v[1]); st.setProperty('--hx', v[2]); st.setProperty('--hy', v[3]);
  },
  step(dt, now) {
    const root = this.rootEl; if (!root) return 200;
    if (this.mDirty || now - (this.mAt || 0) > 1500) this.measure();
    const rest = { x: Math.min(90, (this.rw || 390) * .16), y: 36 }, motion = this.motionOn();
    if (this.placed) this.T = { ...this.placed };
    else if (!this.inside && now - this.lastPointer > 1500) { if (motion && !this.lowPower()) { const a = this.t * 2 * Math.PI / 10; this.T = { x: rest.x + Math.sin(a) * 70, y: rest.y + Math.sin(a * 2) * 26 }; } else this.T = rest; }
    const k = this.reduce ? 1 : 1 - Math.exp(-dt * 8);
    this.L.x += (this.T.x - this.L.x) * k; this.L.y += (this.T.y - this.L.y) * k;
    const busy = Object.values(this.sw).some(a => a.kT < 1 || Math.abs(a.hov - a.hovT) > .01 || Math.abs(a.prs - a.prsT) > .01 || (a.g > .01 && motion)) || this.barBusy;
    // interaction runs at full rate; while Now is idle under frosted tiles the passive light steps at 5/s (200 ms) instead of 20/s; a still page sleeps
    const moving = Math.abs(this.T.x - this.L.x) + Math.abs(this.T.y - this.L.y) > .4, breathe = motion && !this.placed && !this.inside && !this.lowPower();
    const nowIdle = (this.state.tab || 'now') === 'now' && !this.state.amb && !this.inside && now - this.lastPointer > 1500;
    const passive = nowIdle ? 200 : this.lowPower() ? 100 : 50, handOn = (this.inside && (moving || now - this.lastPointer < 300)) || this.barDrag || this.barBusy || Object.values(this.sw).some(a => a.kT < 1 || Math.abs(a.hov - a.hovT) > .01 || Math.abs(a.prs - a.prsT) > .01);
    const nap = handOn ? 0 : busy || breathe || moving ? passive : 400;
    if (!handOn && now - this.lastDraw < passive - 4) return Math.max(4, passive - (now - this.lastDraw)); this.lastDraw = now;
    const Lk = Math.round(this.L.x / 2) + ',' + Math.round(this.L.y / 2);
    // every layout read of the frame (the scroll bar's) comes before its style writes, so nothing forces a second style
    // and layout pass inside the frame
    this.Lk2 = Lk; this.stepScroll(dt, now);
    if (Lk !== this.Lk) {
      this.Lk = Lk;
      // the light's pool is its own layer, moved on the compositor: no repaint of the page, no style work
      let bed = this.bedEl; if (!bed || !bed.isConnected) { bed = this.bedEl = document.createElement('div'); bed.className = 'lbed'; bed.setAttribute('aria-hidden', 'true'); root.prepend(bed); }
      bed.style.transform = 'translate3d(' + Math.round(this.L.x) + 'px,' + Math.round(this.L.y) + 'px,0)';
      const hf = this.hfEl && this.hfEl.isConnected ? this.hfEl : (this.hfEl = root.querySelector('.hfield')); if (hf) { hf.style.setProperty('--lx', Math.round(this.L.x) + 'px'); hf.style.setProperty('--ly', Math.round(this.L.y) + 'px'); }
    }
    // the lit keys follow the light exactly under the hand; while it only breathes, a few times a second and in coarser steps
    const fine = handOn || this.inside; if (this.Lk !== this.shK && (fine || now - (this.shAt || 0) > 160)) { this.shK = this.Lk; this.shAt = now; for (const p of this.lit) this.shade(p, fine ? 100 : 25); }
    for (const key in this.sw) this.stepSwitch(key, dt, now);
    return nap;
  },
  // ---- the inset prism switch (Controls board, scaled to a 60 x 32 track) ----
  swOn(key) { if (key === 'rep') return reportsOn(); if (key.startsWith('snd.')) { const S = sndS(), k = key.slice(4); return k === 'on' ? !!S.on : !!(S.on && S[k]); /* with sound off, every switch under it reads off */ } return key === 'pass' ? this.state.passAlert : !!((this.wmap()[this.curId] || {})[key]); },
  // the Now page shares the Launches tab's watch list (kept on this device); its alert switches live on each entry
  wmap() { const w = readWatch(), out = {}; for (const id in w) out['ll:' + id] = { moved: w[id].nmoved !== false, hold: w[id].nhold !== false }; return out; },
  swH(key) {
    const a = () => (this.sw[key] = this.sw[key] || {});
    return { ref: c => { this.swEl[key] = c; this.mDirty = true; }, enter: () => { a().hovT = 1; }, leave: () => { a().hovT = 0; a().prsT = 0; }, down: () => { a().prsT = 1; }, up: () => { a().prsT = 0; } };
  },
  caustic(w, h, time) {
    if (this.cFrame === Math.round(time * 30)) return this.cv3; this.cFrame = Math.round(time * 30);
    if (!this.cv3) { this.cv3 = [0, 1, 2].map(() => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }); this.cdata = this.cv3.map(c => c.getContext('2d').createImageData(w, h)); }
    const cols = [[200, 255, 222], [196, 178, 255], [255, 198, 160]], TAU = 6.2831853;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const px0 = (x / h) * TAU * .9 - 250, py0 = (y / h) * TAU * .9 - 250; let ix = px0, iy = py0, c = 1;
      for (let n = 0; n < 4; n++) { const t = time * (1 - 3.5 / (n + 1)), nx = px0 + Math.cos(t - ix) + Math.sin(t + iy), ny = py0 + Math.sin(t - iy) + Math.cos(t + ix); ix = nx; iy = ny; c += 1 / Math.hypot(px0 / (Math.sin(ix + t) / .005), py0 / (Math.cos(iy + t) / .005)); }
      c /= 4; c = 1.17 - Math.pow(c, 1.4);
      const v = Math.min(1, Math.pow(Math.abs(c), 8)), o = (y * w + x) * 4;
      for (let k = 0; k < 3; k++) { const d = this.cdata[k].data, col = cols[k]; d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = Math.round(v * 255); }
    }
    this.cv3.forEach((c, k) => c.getContext('2d').putImageData(this.cdata[k], 0, 0));
    return this.cv3;
  },
  stepSwitch(key, dt, now) {
    const c = this.swEl[key]; if (!c || !c.isConnected) return;
    const a = this.sw[key]; if (a.cx == null) return;
    const on = this.swOn(key), S = x => { x = Math.max(0, Math.min(1, x)); return x * x * x * (x * (x * 6 - 15) + 10); };
    if (a.kx == null) { a.kx = on ? 1 : 0; a.kT = 1; a.g = on ? 1 : 0; a.on = on; a.hov = a.hovT = a.prs = a.prsT = 0; a.gT0 = -1; }
    if (on !== a.on) { a.on = on; a.kFrom = a.kx; a.kTo = on ? 1 : 0; a.kT = 0; a.gT0 = now; haptic(10); uiSound(on ? 'on' : 'off'); }
    if (a.kT < 1) { a.kT = Math.min(1, a.kT + dt / .1); a.kx = a.kFrom + (a.kTo - a.kFrom) * S(a.kT); }
    const ez = (cur, tgt, rate) => cur + (tgt - cur) * (1 - Math.exp(-dt * rate));
    a.hov = ez(a.hov, a.hovT || 0, 16); a.prs = ez(a.prs, a.prsT || 0, 30);
    const since = (now - a.gT0) / 1000, gTarget = on ? (a.gT0 < 0 ? 1 : Math.min(1, Math.max(0, (since - .08) / .4))) : 0;
    a.g = on ? Math.max(a.g, S(gTarget)) : Math.max(0, a.g - dt / .12);
    const g = a.g, hov = a.hov, prs = a.prs, motion = this.motionOn(), dark = this.rootEl.classList.contains('dk');
    const sk = [this.Lk, Math.round(a.kx * 1000), Math.round(hov * 200), Math.round(prs * 200), Math.round(g * 500), dark].join();
    if (sk === a.sk && (g <= .01 || !motion || now - (a.t30 || 0) < (this.lowPower() ? 96 : 46))) return; a.sk = sk; a.t30 = now;
    const s = .47, W = 60, H = 32, R = 16, X0 = 24, Y0 = 24;
    let lx = this.L.x - a.cx, ly = this.L.y - a.cy; const ld = Math.hypot(lx, ly) || 1, ux = lx / ld, uy = ly / ld;
    const sx = Math.max(-1.6, Math.min(1.6, -lx / this.lz)), sy = Math.max(-1.6, Math.min(1.6, -ly / this.lz));
    const ctx = c.getContext('2d'); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height); ctx.setTransform(2, 0, 0, 2, 2 * X0, 2 * Y0);
    const pillP = (x, y, w, h, rad) => { ctx.moveTo(x + rad, y); ctx.lineTo(x + w - rad, y); ctx.arc(x + w - rad, y + rad, rad, -Math.PI / 2, Math.PI / 2); ctx.lineTo(x + rad, y + h); ctx.arc(x + rad, y + rad, rad, Math.PI / 2, Math.PI * 1.5); ctx.closePath(); };
    const spec = [[184, 166, 224], [156, 195, 234], [127, 209, 174], [241, 220, 154], [242, 180, 143]];
    const conic = (x, y, a0, alpha) => {
      if (!ctx.createConicGradient) { const gr = ctx.createLinearGradient(x - 10, y, x + 10, y); spec.forEach((cc, k) => gr.addColorStop(k / 4, 'rgba(' + cc + ',' + alpha + ')')); return gr; }
      const gr = ctx.createConicGradient(a0, x, y); gr.addColorStop(0, 'rgba(' + spec[0] + ',0)');
      spec.forEach((cc, k) => gr.addColorStop(.08 + k * .085, 'rgba(' + cc + ',' + alpha + ')')); gr.addColorStop(.5, 'rgba(' + spec[4] + ',0)'); gr.addColorStop(1, 'rgba(' + spec[0] + ',0)'); return gr;
    };
    const d = Math.min(1.2, .3 + .7 * hov + .25 * prs);
    // 1. green flood spilling out of the track, away from the light
    if (g > .01) {
      ctx.save(); ctx.translate(W / 2 + Math.max(-6, Math.min(6, sx * 7)), H / 2 + 4 + Math.max(-6, Math.min(6, sy * 7))); ctx.scale(1.7, .8);
      const fl = ctx.createRadialGradient(0, 0, 0, 0, 0, 26); fl.addColorStop(0, 'rgba(52,226,128,' + (.9 * g).toFixed(3) + ')'); fl.addColorStop(.45, 'rgba(63,224,138,' + (.45 * g).toFixed(3) + ')'); fl.addColorStop(1, 'rgba(63,224,138,0)');
      ctx.fillStyle = fl; ctx.fillRect(-30, -30, 60, 60); ctx.restore();
    }
    // 2. the lip of the cut: lit edge away from the light, shaded edge toward it
    ctx.save(); ctx.lineWidth = 1; ctx.strokeStyle = dark ? 'rgba(255,255,255,.1)' : 'rgba(255,255,255,.95)'; ctx.translate(-ux * .7, -uy * .7); ctx.beginPath(); pillP(-.5, -.5, W + 1, H + 1, R + .5); ctx.stroke(); ctx.restore();
    ctx.save(); ctx.lineWidth = 1; ctx.strokeStyle = dark ? 'rgba(0,0,0,.6)' : 'rgba(36,48,44,.18)'; ctx.translate(ux * .7, uy * .7); ctx.beginPath(); pillP(-.5, -.5, W + 1, H + 1, R + .5); ctx.stroke(); ctx.restore();
    // 3. floor: the same matte as the surface around it, or spring green when on
    ctx.save(); ctx.beginPath(); pillP(0, 0, W, H, R); ctx.clip();
    ctx.fillStyle = dark ? '#1a1d1e' : '#efede8'; ctx.fillRect(0, 0, W, H);
    const kxp = R + a.kx * (W - 2 * R);
    if (g > .01) {
      ctx.globalAlpha = g;
      const gf = ctx.createRadialGradient(kxp - (a.kx > .5 ? 16 : -16), H / 2, 2, W / 2, H / 2, 38); gf.addColorStop(0, '#5cf5a0'); gf.addColorStop(.45, '#2fd679'); gf.addColorStop(1, '#0f8a47');
      ctx.fillStyle = gf; ctx.fillRect(0, 0, W, H);
      const cs = this.caustic(64, 26, (motion ? this.t * .32 : 0) + 23);
      ctx.imageSmoothingEnabled = true; ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = .95 * g; ctx.drawImage(cs[0], 0, 0, W, H); ctx.globalAlpha = .3 * g; ctx.drawImage(cs[1], -.7, -.2, W, H); ctx.drawImage(cs[2], .7, .2, W, H);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    }
    // 4. the knob: a clean matte disc, slightly smaller as it sinks deeper
    const kr = 12 * (1 - .025 * d), ky = H / 2;
    ctx.save(); ctx.shadowColor = g > .5 ? 'rgba(6,70,34,.45)' : dark ? 'rgba(0,0,0,.6)' : 'rgba(36,48,44,.22)'; ctx.shadowBlur = 3; ctx.shadowOffsetX = -ux * 2; ctx.shadowOffsetY = -uy * 2;
    ctx.beginPath(); ctx.arc(kxp, ky, kr, 0, Math.PI * 2);
    const kf = ctx.createRadialGradient(kxp + ux * kr * .45, ky + uy * kr * .45, 1, kxp, ky, kr);
    if (dark) { kf.addColorStop(0, '#e6e2d9'); kf.addColorStop(.65, '#c9c5bd'); kf.addColorStop(1, '#9e9a93'); } else { kf.addColorStop(0, '#ffffff'); kf.addColorStop(.65, '#f4f2ed'); kf.addColorStop(1, '#e2ded6'); }
    ctx.fillStyle = kf; ctx.fill(); ctx.restore();
    if (g > .01) { ctx.save(); ctx.beginPath(); ctx.arc(kxp, ky, kr, 0, Math.PI * 2); ctx.clip(); ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(70,240,145,' + (.75 * g).toFixed(3) + ')'; if ('filter' in ctx) ctx.filter = 'blur(1px)'; ctx.beginPath(); ctx.arc(kxp + ux, ky + uy, kr, 0, Math.PI * 2); ctx.stroke(); if ('filter' in ctx) ctx.filter = 'none'; ctx.restore(); }
    // 5. the walls shade everything inside: deeper when the whole switch sinks on hover and press
    ctx.save(); ctx.shadowColor = g > .5 ? 'rgba(4,46,22,' + (.35 + .25 * d).toFixed(3) + ')' : dark ? 'rgba(0,0,0,' + (.5 + .3 * d).toFixed(3) + ')' : 'rgba(36,48,44,' + (.18 + .32 * d).toFixed(3) + ')';
    ctx.shadowBlur = 3 + 6 * d; ctx.shadowOffsetX = 2 * (-ux) * (1 + 3 * d); ctx.shadowOffsetY = 2 * (-uy) * (1 + 3 * d);
    ctx.beginPath(); ctx.rect(-30, -30, W + 60, H + 60); pillP(0, 0, W, H, R); ctx.fillStyle = '#000'; ctx.fill('evenodd'); ctx.restore();
    // 6. the walls glow with a prism that diffuses inward and onto the knob
    const la = Math.atan2(-uy, -ux) - Math.PI / 4, pg = (.08 + .6 * hov + .15 * prs) * (1 - .55 * g);
    if (pg > .045) {
      if ('filter' in ctx) ctx.filter = 'blur(3px)';
      ctx.lineWidth = 8; ctx.strokeStyle = conic(W / 2, H / 2, la, pg); ctx.beginPath(); pillP(0, 0, W, H, R); ctx.stroke();
      ctx.save(); ctx.beginPath(); ctx.arc(kxp, ky, kr, 0, Math.PI * 2); ctx.clip(); ctx.lineWidth = 6; ctx.strokeStyle = conic(kxp, ky, la, pg * .85); ctx.beginPath(); ctx.arc(kxp, ky, kr + 1, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      if ('filter' in ctx) ctx.filter = 'none';
    }
    ctx.lineWidth = 1; ctx.strokeStyle = conic(W / 2, H / 2, la, (.25 + .5 * hov) * (1 - .4 * g)); ctx.beginPath(); pillP(.6, .6, W - 1.2, H - 1.2, R - .6); ctx.stroke();
    ctx.restore();
  },
  // ---- the prism scroll bar (Controls board) ----
  barTo(clientY, grab) { const sc = this.scEl(), wrap = this.barEl && this.barEl.parentElement; if (!sc || !wrap || !this.thumb) return; const b = wrap.getBoundingClientRect(), y = clientY - b.top, pad = 8, len = this.thumb[1] - this.thumb[0], track = wrap.clientHeight - pad * 2; sc.scrollTop = Math.max(0, Math.min(1, (y - grab - pad) / Math.max(1, track - len))) * (sc.scrollHeight - sc.clientHeight); },
  scEl() { return this.rw >= 900 && this.sideEl && this.sideEl.isConnected && !(this.rootEl && this.rootEl.classList.contains('ambient')) ? this.sideEl : this.bodyEl; },
  stepScroll(dt, now) {
    const sc = this.scEl(), c = this.barEl; if (!sc || !c) return;
    if (sc !== this.lastSc) { this.lastSc = sc; this.y1 = null; this.barK = ''; }
    const M = this.scM && this.scM.sc === sc ? this.scM : { H: c.parentElement.clientHeight, VH: sc.clientHeight, SH: sc.scrollHeight, st: sc.scrollTop };
    const wrap = c.parentElement, H = M.H, VH = M.VH, SH = M.SH, can = SH > VH + 4;
    if (can !== this.barCan) { this.barCan = can; this.forceUpdate(); }
    if (!can) { this.barBusy = false; return; }
    if (c.height !== H * 2) { c.height = H * 2; this.barK = ''; }
    const max = Math.max(1, SH - VH), st = M.st, p = Math.min(1, Math.max(0, st / max)), reduce = !this.motionOn();
    const v = (st - (this.lastSt == null ? st : this.lastSt)) / Math.max(dt, 1e-3); this.lastSt = st;
    this.vel = (this.vel || 0) + (v - (this.vel || 0)) * (1 - Math.exp(-dt * 10)); if (!isFinite(this.vel)) this.vel = 0;
    const pad = 8, track = H - pad * 2, len = Math.max(64, track * VH / SH), t1 = pad + p * (track - len), t2 = t1 + len;
    this.thumb = [t1, t2];
    if (this.y1 == null) { this.y1 = t1; this.y2 = t2; this.v1 = 0; this.v2 = 0; }
    const down = this.vel > 0, kF = 1400, cF = 75, kS = 240, cS = 24, k1 = down ? kS : kF, c1 = down ? cS : cF, k2 = down ? kF : kS, c2 = down ? cF : cS;
    if (reduce || this.barDrag) { this.y1 = t1; this.y2 = t2; this.v1 = this.v2 = 0; }
    else { const n = Math.max(1, Math.ceil(Math.min(dt, .1) / .004)), h = Math.min(dt, .1) / n; for (let i = 0; i < n; i++) { this.v1 += (k1 * (t1 - this.y1) - c1 * this.v1) * h; this.y1 += this.v1 * h; this.v2 += (k2 * (t2 - this.y2) - c2 * this.v2) * h; this.y2 += this.v2 * h; } }
    if (!isFinite(this.y1) || !isFinite(this.y2) || !isFinite(this.v1) || !isFinite(this.v2)) { this.y1 = t1; this.y2 = t2; this.v1 = this.v2 = 0; }
    const W = (this.wBar = (this.wBar || 6) + ((this.barHover || this.barDrag ? 10 : 6) - (this.wBar || 6)) * (1 - Math.exp(-dt * 14)));
    const speed = Math.min(1, Math.abs(this.vel) / 1800), stretch = Math.max(0, (this.y2 - this.y1) / len - 1);
    this.energy = (this.energy || 0) + (speed - (this.energy || 0)) * (1 - Math.exp(-dt * (speed > this.energy ? 12 : 3)));
    const e = this.energy; this.barBusy = e > .01 || Math.abs(this.y1 - t1) > .2 || Math.abs(this.y2 - t2) > .2 || Math.abs(W - (this.barHover || this.barDrag ? 10 : 6)) > .05;
    const now100 = Math.round(p * 100); if (now100 !== this.state.barNow && now - (this.lastBarSet || 0) > 250) { this.lastBarSet = now; this.setState({ barNow: now100 }); }
    if (!this.barOff || this.barOff.w !== wrap) { const rr = this.rootEl.getBoundingClientRect(), wr = wrap.getBoundingClientRect(); this.barOff = { w: wrap, ox: wr.right - rr.left - 70, oy: wr.top - rr.top }; }
    const ox = this.barOff.ox, oy = this.barOff.oy, Lx = this.L.x - ox, Ly = this.L.y - oy;
    const bk = [this.Lk2, Math.round(this.y1 * 4), Math.round(this.y2 * 4), Math.round(W * 10), Math.round(e * 200), Math.round(p * 400), H, this.rootEl.className].join();
    if (bk === this.barK) return; this.barK = bk;
    const CW = 70, cx = CW - 11, y1 = this.y1, y2 = Math.max(this.y1 + W + 4, this.y2);
    const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.setTransform(2, 0, 0, 2, 0, 0);
    const ang = Math.atan2(Ly - (y1 + y2) / 2, Lx - cx), phase = .12 * Math.sin(ang) + .1 * (p - .5);
    const spec = ['184,166,224', '156,195,234', '127,209,174', '241,220,154', '242,180,143'];
    const specGrad = (ya, yb, alpha, sat) => { const gr = g.createLinearGradient(0, ya, 0, yb); spec.forEach((col, k) => { const [rr, gg, bb] = col.split(',').map(Number), m = x => Math.round(255 - (255 - x) * sat); gr.addColorStop(Math.min(1, Math.max(0, k / 4 + phase)), 'rgba(' + m(rr) + ',' + m(gg) + ',' + m(bb) + ',' + alpha + ')'); }); return gr; };
    // a soft prism cast on the page beside the thumb, fading to nothing
    const spread = 60 + 50 * e, hy1 = Math.max(4, y1 - spread * .35), hy2 = Math.min(H - 4, y2 + spread * .35);
    g.save(); g.globalAlpha = .16 + .42 * e;
    { const q = 4, m = 32, hw = 16 + m, x0 = cx - 18 - hw, ya = hy1 - m, hh = hy2 - hy1 + 2 * m, bw = Math.ceil(2 * hw * 2 / q), bh = Math.ceil(hh * 2 / q);
      const b = this.haloC || (this.haloC = document.createElement('canvas')); if (b.width !== bw) b.width = bw; if (b.height !== bh) b.height = bh;
      const bg = b.getContext('2d'); bg.setTransform(1, 0, 0, 1, 0, 0); bg.clearRect(0, 0, bw, bh); bg.setTransform(2 / q, 0, 0, 2 / q, -x0 * 2 / q, -ya * 2 / q);
      const hg = bg.createLinearGradient(0, hy1, 0, hy2); spec.forEach((col, k) => hg.addColorStop(Math.min(1, Math.max(0, .08 + k * .21 + phase)), 'rgba(' + col + ',1)'));
      // the spectrum, then a soft radial falloff cut into it (no canvas blur: Safari has none, and drew a hard ellipse)
      bg.fillStyle = hg; bg.fillRect(x0, ya, 2 * hw, hh);
      bg.globalCompositeOperation = 'destination-in'; bg.save(); bg.translate(cx - 18, (hy1 + hy2) / 2); bg.scale(16 + m * .55, (hy2 - hy1) / 2 + m * .55);
      const fo = bg.createRadialGradient(0, 0, 0, 0, 0, 1); fo.addColorStop(0, 'rgba(0,0,0,1)'); fo.addColorStop(.38, 'rgba(0,0,0,.78)'); fo.addColorStop(.7, 'rgba(0,0,0,.25)'); fo.addColorStop(1, 'rgba(0,0,0,0)');
      bg.fillStyle = fo; bg.fillRect(-1, -1, 2, 2); bg.restore(); bg.globalCompositeOperation = 'source-over';
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, bw, bh, x0, ya, bw * q / 2, bh * q / 2); }
    g.restore();
    const dk = this.rootEl.classList.contains('dk'); g.fillStyle = dk ? 'rgba(0,0,0,.6)' : 'rgba(64,68,82,.16)'; g.fillRect(cx - .5, pad, 1, H - pad * 2); g.fillStyle = dk ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.85)'; g.fillRect(cx + .5, pad, 1, H - pad * 2);
    const fw = W * (.62 - .22 * Math.min(1, stretch * 2)), sat = .35 + .55 * e, R = (W + 3) / 2;
    const sxo = Math.max(-3, Math.min(3, 4 * (cx - Lx) / 330)), syo = Math.max(-3, Math.min(3, 4 * ((y1 + y2) / 2 - Ly) / 330));
    g.save(); g.shadowColor = 'rgba(36,48,44,.22)'; g.shadowBlur = 6; g.shadowOffsetX = sxo * 2; g.shadowOffsetY = syo * 2;
    const pill = (x, ya, w, yb) => { const rad = w / 2; g.beginPath(); g.moveTo(x - rad, ya + rad); g.arc(x, ya + rad, rad, Math.PI, 0); g.lineTo(x + rad, yb - rad); g.arc(x, yb - rad, rad, 0, Math.PI); g.closePath(); };
    pill(cx, y1 + R * .6, fw, y2 - R * .6); g.fillStyle = specGrad(y1, y2, 1, sat); g.fill(); g.restore();
    const lit = Lx < cx ? -1 : 1; g.fillStyle = dk ? 'rgba(255,255,255,.2)' : 'rgba(255,255,255,.7)'; g.fillRect(cx + (lit < 0 ? -fw / 2 : fw / 2 - .8), y1 + R, .8, Math.max(0, y2 - y1 - 2 * R));
    const bead = (yc, cols) => {
      g.save(); g.shadowColor = 'rgba(36,48,44,.25)'; g.shadowBlur = 5; g.shadowOffsetX = sxo * 2; g.shadowOffsetY = syo * 2; g.beginPath(); g.arc(cx, yc, R, 0, Math.PI * 2);
      const dx = Math.max(-1, Math.min(1, (Lx - cx) / 160)), dy = Math.max(-1, Math.min(1, (Ly - yc) / 160)), bg = g.createRadialGradient(cx + dx * R * .5, yc + dy * R * .5, .3, cx, yc, R);
      if (dk) { bg.addColorStop(0, '#5a6063'); bg.addColorStop(.6, '#3a3f41'); bg.addColorStop(1, '#25292a'); } else { bg.addColorStop(0, '#ffffff'); bg.addColorStop(.6, '#f5f3ee'); bg.addColorStop(1, '#e3dfd8'); } g.fillStyle = bg; g.fill(); g.restore();
      const a0 = Math.atan2(-dy, -dx), fr = g.createLinearGradient(cx - R, yc, cx + R, yc); fr.addColorStop(0, 'rgba(' + cols[0] + ',' + (.55 + .4 * e) + ')'); fr.addColorStop(1, 'rgba(' + cols[1] + ',' + (.55 + .4 * e) + ')');
      g.strokeStyle = fr; g.lineWidth = 1.3; g.beginPath(); g.arc(cx, yc, R - .6, a0 - 1.1, a0 + 1.1); g.stroke();
      g.fillStyle = 'rgba(255,255,255,.95)'; g.beginPath(); g.arc(cx + dx * R * .45, yc + dy * R * .45, .9, 0, Math.PI * 2); g.fill();
    };
    bead(y1 + R, [spec[0], spec[1]]); bead(y2 - R, [spec[3], spec[4]]);
  },
  bodyTop() { if (!this.bodyEl || !this.rootEl) return 0; return this.bodyEl.getBoundingClientRect().top - this.rootEl.getBoundingClientRect().top; },
};
