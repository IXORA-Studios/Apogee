// Now's planet: the limb and its relief, the contour field behind the hero, and the sky chart for passes.
// Mixed into Logic (logic.js): `this` is the app.
import { LimbFX, limbFrame, spring } from './limbfx.js';
import { travel } from '../planet/travel.js';
import { compass as cmp16, fists as fistsOf } from '../sky/passes';

export default {
  /** where the horizon stands in the window and which side of the Earth looks out of it (planet/travel.js) */
  limbPlace() {
    const cv = this.limbEl, p = this.lp, root = this.rootEl; if (!cv || !cv.isConnected || !p || !root) return null; const a = root.getBoundingClientRect(), b = cv.getBoundingClientRect(); if (!b.width || !b.height) return null;
    const d = Math.min(2, window.devicePixelRatio || 1), f = limbFrame({ lat: p.lat, lon: p.lon, t: p.t, rF: 1.4, top: Math.round(10 * d) / d, padY: .3, vw: b.width - this.sideW() }, b.width, b.height), x = b.left - a.left, y = b.top - a.top;
    return { cx: x + f.cx, cy: y + f.cy, r: f.R, turn: [...f.Rv, ...f.U, ...f.C], pin: f.P, floor: y + b.height, seen: y > 0 && y < a.height - 40 };
  },
  queueLimb() { cancelAnimationFrame(this.lq); this.lq = requestAnimationFrame(() => { this.drawLimb(); this.drawTopo(); this.drawOrb(); }); },
  // In orbit now: the same planet as a whole disc, drawn once (and every 10 min for the day-night edge)
  drawOrb() {
    const cv = this.orbEl; if (!cv || !this.tex) return;
    const S0 = cv.clientWidth; if (!S0) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), S = Math.round(S0 * dpr), dark = !!(this.rootEl && this.rootEl.classList.contains('dk')), t = Date.now();
    const sig = [S, dark, Math.round(t / 6e5)].join('|'); if (sig === this.orbSig) return; this.orbSig = sig; cv.width = S; cv.height = S; if (this.orbKeep && this.orbKeep.sig === sig) { cv.getContext('2d').putImageData(this.orbKeep.img, 0, 0); return; }   // as it was when you left
    const top = Math.round(S * .02), R = S * .48;
    const r = this.limbPx(this.tex, this.TW, this.TH, S, S, { lat: 24, lon: -42, t, dark, rF: .48, top, padY: R / (S - top), relief: 9, s: dpr });
    this.orbKeep = { sig, img: new ImageData(r.px, S, S) }; cv.getContext('2d').putImageData(this.orbKeep.img, 0, 0);
  },
  // look 02: contour lines of the ground around the site, drawn once into a mask; the pearl colour lives in CSS
  drawTopo() {
    const el = this.decoEl, p = this.lp;
    if (!el) return;
    if (!this.tex || !p) return;
    const W0 = el.clientWidth, H0 = el.clientHeight; if (!W0 || !H0) return;
    // the ground is centred on the planet: in the space the side window leaves on a wide window
    const pw = this.sideW();
    const dpr = Math.min(2, window.devicePixelRatio || 1), sig = [W0, H0, pw, p.lat, p.lon, dpr].join('|'); if (sig === this.topoSig) return; this.topoSig = sig;
    if (this.topoKeep === sig && this.topoURL) { el.style.webkitMaskImage = el.style.maskImage = 'url(' + this.topoURL + ')'; return; }   // the same ground as when you left
    const W = Math.round(W0 * dpr), H = Math.round(H0 * dpr), cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
    const tex = this.tex, TW = this.TW, TH = this.TH;
    const smp = (la, lo, ch) => { let x = ((lo + 180) / 360) * TW - .5, y = Math.min(TH - 1.001, Math.max(0, ((90 - la) / 180) * TH - .5)); x = ((x % TW) + TW) % TW; const x0 = x | 0, y0 = y | 0, x1 = (x0 + 1) % TW, fx = x - x0, fy = y - y0, A = tex[(y0 * TW + x0) * 4 + ch], B = tex[(y0 * TW + x1) * 4 + ch], C = tex[((y0 + 1) * TW + x0) * 4 + ch], D = tex[((y0 + 1) * TW + x1) * 4 + ch]; return ((A * (1 - fx) + B * fx) * (1 - fy) + (C * (1 - fx) + D * fx) * fy) / 255; };
    const k = Math.max(W0 / 20, 14), cs = Math.cos(p.lat * Math.PI / 180), ox = (W0 - pw) * .5, oy = H0 * .8;
    const st = 6, nx = Math.ceil(W0 / st) + 1, ny = Math.ceil(H0 / st) + 1, hg = new Float32Array(nx * ny), mg = new Float32Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const la = p.lat - (j * st - oy) / k, lo = p.lon + (i * st - ox) / (k * cs); hg[j * nx + i] = smp(la, lo, 0) * 8848; mg[j * nx + i] = smp(la, lo, 1); }
    const T = [[], [0, 3], [0, 1], [1, 3], [1, 2], [0, 3, 1, 2], [0, 2], [2, 3], [2, 3], [0, 2], [0, 1, 2, 3], [1, 2], [1, 3], [0, 1], [0, 3], []];
    const iso = (G, lv, P) => {
      for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
        const o = j * nx + i, a = G[o], b = G[o + 1], c = G[o + nx + 1], d = G[o + nx];
        const m = (a > lv ? 1 : 0) | (b > lv ? 2 : 0) | (c > lv ? 4 : 0) | (d > lv ? 8 : 0); if (!m || m === 15) continue;
        const x = i * st, y = j * st, E = [[x + st * (lv - a) / (b - a), y], [x + st, y + st * (lv - b) / (c - b)], [x + st * (lv - d) / (c - d), y + st], [x, y + st * (lv - a) / (d - a)]], sg = T[m];
        for (let q = 0; q < sg.length; q += 2) { const u = E[sg[q]], w = E[sg[q + 1]]; P.moveTo(u[0] * dpr, u[1] * dpr); P.lineTo(w[0] * dpr, w[1] * dpr); }
      }
    };
    // the lines of one ground (or of two grounds part way from one to the other), with the graticule at alpha ga
    const paint = (g, H1, M1, ga) => {
      const fade = g.createLinearGradient(0, 0, 0, H); fade.addColorStop(0, 'rgba(0,0,0,.28)'); fade.addColorStop(.55, 'rgba(0,0,0,.8)'); fade.addColorStop(1, '#000');
      g.strokeStyle = fade; g.lineCap = 'round'; g.setLineDash([]); g.globalAlpha = 1;
      const thin = new Path2D(), bold = new Path2D(), coast = new Path2D();
      for (let lv = 500; lv < 6000; lv += 500) iso(H1, lv, lv % 1500 ? thin : bold);
      iso(M1, .5, coast);
      g.lineWidth = .7 * dpr; g.stroke(thin); g.lineWidth = 1 * dpr; g.stroke(bold); g.lineWidth = 1.4 * dpr; g.stroke(coast);
      if (ga <= 0) return;
      // a faint graticule every 5 degrees, so open sea still reads as ground under the light
      g.globalAlpha = .3 * ga; g.lineWidth = .7 * dpr; g.setLineDash([1.5 * dpr, 5 * dpr]); const gr = new Path2D();
      for (let lo = Math.ceil((p.lon - ox / (k * cs)) / 5) * 5; lo <= p.lon + (W0 - ox) / (k * cs); lo += 5) { const x = (ox + (lo - p.lon) * k * cs) * dpr; gr.moveTo(x, 0); gr.lineTo(x, H); }
      for (let la = Math.floor((p.lat + oy / k) / 5) * 5; la >= p.lat - (H0 - oy) / k; la -= 5) { const y = (oy - (la - p.lat) * k) * dpr; gr.moveTo(0, y); gr.lineTo(W, y); }
      g.stroke(gr); g.globalAlpha = 1; g.setLineDash([]);
    };
    paint(g, hg, mg, 1);
    const here = p.lat.toFixed(3) + ',' + p.lon.toFixed(3), old = this.topoG, moved = this.topoLL && this.topoLL !== here;
    this.topoLL = here; this.topoG = { hg, mg, nx, ny, W0, H0 };
    const flow = moved && old && old.nx === nx && old.ny === ny && old.W0 === W0 && old.H0 === H0 && this.motionOn() && el.parentNode;
    // a new site: the contour lines flow into the new pad's relief, each easing to its new shape on the planet's spring.
    // Drawn on a canvas the shape of the layer, in the layer's colours, for the 0.8 s; then the new mask takes over.
    let fl = null;
    if (flow) {
      const ov = document.createElement('canvas'); ov.width = W; ov.height = H; ov.setAttribute('aria-hidden', 'true');
      const cs0 = getComputedStyle(el); ov.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:0;opacity:' + cs0.opacity;
      el.parentNode.insertBefore(ov, el); el.style.visibility = 'hidden';
      const og = ov.getContext('2d'), hx = parseFloat(cs0.getPropertyValue('--hx')) || 0, ang = (118 + hx * 60 - 90) * Math.PI / 180;
      const len = Math.abs(W * Math.cos(ang)) + Math.abs(H * Math.sin(ang)), cx2 = W / 2, cy2 = H / 2;
      const grad = og.createLinearGradient(cx2 - Math.cos(ang) * len / 2, cy2 - Math.sin(ang) * len / 2, cx2 + Math.cos(ang) * len / 2, cy2 + Math.sin(ang) * len / 2);
      [[0, '#b7a6ea'], [.24, '#8cc6ec'], [.48, '#86dcb8'], [.72, '#efd28a'], [1, '#eaa6c6']].forEach(([o, c]) => grad.addColorStop(o, c));
      const hT = new Float32Array(nx * ny), mT = new Float32Array(nx * ny), tok = this.topoFlowTok = (this.topoFlowTok || 0) + 1;
      let t0 = 0, last = -1, aDone = false, mDone = false;
      const end = () => { ov.remove(); el.style.visibility = ''; }, tryEnd = () => { if (aDone && mDone) end(); };
      const frame = now => {
        if (tok !== this.topoFlowTok || !ov.isConnected) { end(); return; }
        if (!t0) t0 = now; if (last >= 0 && now - last < 32) { requestAnimationFrame(frame); return; } last = now;
        const x = Math.min(1, (now - t0) / 800), e = spring(x);
        for (let i = 0; i < hT.length; i++) { hT[i] = old.hg[i] + (hg[i] - old.hg[i]) * e; mT[i] = old.mg[i] + (mg[i] - old.mg[i]) * e; }
        og.globalCompositeOperation = 'source-over'; og.clearRect(0, 0, W, H); paint(og, hT, mT, Math.max(0, (e - .6) / .4));
        og.globalCompositeOperation = 'source-in'; og.fillStyle = grad; og.fillRect(0, 0, W, H);
        if (x < 1) requestAnimationFrame(frame); else { aDone = true; tryEnd(); }
      };
      requestAnimationFrame(frame);
      fl = { done: () => { mDone = true; tryEnd(); } };
    }
    // encoded off the main thread; the mask goes on when it is ready (a frame or two later), the old one is let go after
    const apply = blob => {
      if (!blob || this.topoSig !== sig || !el.isConnected) { fl && fl.done(); return; }
      const obj = URL.createObjectURL(blob), url = 'url(' + obj + ')', oldUrl = this.topoURL;
      this.topoURL = obj; this.topoKeep = sig;
      el.style.webkitMaskImage = url; el.style.maskImage = url;
      setTimeout(() => { if (oldUrl) URL.revokeObjectURL(oldUrl); }, 100);
      fl && fl.done();
    };
    if (cv.toBlob) cv.toBlob(apply, 'image/png'); else fetch(cv.toDataURL('image/png')).then(r => r.blob()).then(apply);
  },
  // one pass across the sky: a great circle peaking at 64 degrees in the SSW, 10 degrees up at each end
  passGeo() {
    const LP = this.livePass;
    if (LP) { if (this.pgK !== LP.rise) { this.pgK = LP.rise; this.pg = LP.pts.map(p => ({ az: p.az, el: p.el })); } return this.pg; }
    if (this.pgK !== 'demo') { this.pgK = 'demo'; this.pg = null; }
    if (this.pg) return this.pg;
    const r = Math.PI / 180, v = (az, el) => [Math.cos(el * r) * Math.sin(az * r), Math.cos(el * r) * Math.cos(az * r), Math.sin(el * r)];
    const P = v(202, 64), A = v(112, 0), U = Math.acos(Math.sin(10 * r) / Math.sin(64 * r)), pts = [];
    for (let i = 0; i <= 60; i++) { const u = -U + 2 * U * i / 60, c = Math.cos(u), sn = Math.sin(u), x = c * P[0] + sn * A[0], y = c * P[1] + sn * A[1], z = c * P[2] + sn * A[2]; pts.push({ az: (Math.atan2(x, y) / r + 360) % 360, el: Math.asin(z) / r }); }
    return (this.pg = pts);
  },
  compass(az) { return ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][Math.round(((az % 360) + 360) % 360 / 22.5) % 16]; },
  // words for the pass: where it appears, peaks and goes, from the real pass when there is one
  passLabels() {
    const LP = this.livePass;
    if (!LP) return { r: 'WNW', h: 'SSW', g: 'ESE', he: 64, hf: 6, face: 202, sunAz: 290 };
    return { r: cmp16(LP.riseAz), h: cmp16(LP.maxAz), g: cmp16(LP.setAz), he: Math.round(LP.maxEl), hf: fistsOf(LP.maxEl), face: LP.maxAz, sunAz: LP.sunAz };
  },
  skySvg(kind, W, H, q, o) {
    const Lb = this.passLabels();
    // on wide screens keep the chart at a readable width and centre it, so the sky is not stretched flat
    if (!o.mini && !o.inner) { const Wc = Math.round(Math.min(W, kind === 1 ? Math.max(390, (H - 112) * 3.4) : kind === 2 ? H + 250 : H + 290)), ox = Math.round((W - Wc) / 2); if (ox > 0) return this.skySvg(kind, Wc, H, q, { ...o, inner: true, ox }).replace('viewBox="0 0 ' + Wc + ' ' + H + '"', 'viewBox="' + (-ox) + ' 0 ' + W + ' ' + H + '"'); }
    const pts = this.passGeo(), mini = o.mini, dk = o.dark, f = n => n.toFixed(1), rad = Math.PI / 180;
    const ink = dk ? '#ece8df' : '#1d2021', dim = dk ? 'rgba(236,232,223,.5)' : 'rgba(29,32,33,.5)', faint = dk ? 'rgba(236,232,223,.16)' : 'rgba(29,32,33,.14)';
    const mono = 'font-family="Red Hat Mono,monospace" font-size="' + (mini ? 7 : 10) + '" letter-spacing=".06em"';
    const T = (x, y, t, a, c) => '<text x="' + f(x) + '" y="' + f(y) + '" ' + mono + ' fill="' + (c || dim) + '" text-anchor="' + (a || 'middle') + '">' + t + '</text>';
    const n = pts.length - 1, qi = Math.max(0, Math.min(n, q * n)), i0 = Math.floor(qi), fr = qi - i0, cur = i0 >= n ? pts[n] : { az: pts[i0].az + (pts[i0 + 1].az - pts[i0].az) * fr, el: pts[i0].el + (pts[i0 + 1].el - pts[i0].el) * fr };
    // the trail: what has crossed already is a long-exposure streak in green, what is to come a pearl dotted path
    const trail = (XY) => {
      const all = pts.map(XY), past = pts.slice(0, i0 + 1).map(XY).concat(q > 0 ? [XY(cur)] : []), d = a => a.map((p, k) => (k ? 'L' : 'M') + f(p[0]) + ' ' + f(p[1])).join(''), b = XY(cur), a0 = all[0];
      let out = '<defs><linearGradient id="skP' + o.id + '" x1="0" x2="1"><stop offset="0" stop-color="#b8a6e0"></stop><stop offset=".5" stop-color="#8cc6ec"></stop><stop offset="1" stop-color="#8fe0bd"></stop></linearGradient>'
        + '<linearGradient id="skG' + o.id + '" gradientUnits="userSpaceOnUse" x1="' + f(a0[0]) + '" y1="' + f(a0[1]) + '" x2="' + f(b[0]) + '" y2="' + f(b[1]) + '"><stop offset="0" stop-color="#3fe08a" stop-opacity="0"></stop><stop offset=".7" stop-color="#3fe08a" stop-opacity=".8"></stop><stop offset="1" stop-color="#8ff7bf"></stop></linearGradient></defs>';
      out += '<path d="' + d(all) + '" fill="none" stroke="url(#skP' + o.id + ')" stroke-width="' + (mini ? 1.2 : 1.6) + '" stroke-dasharray="' + (mini ? '1.5 3' : '2 4') + '" stroke-linecap="round" opacity="' + (q > 0 ? .55 : .95) + '"></path>';
      if (q > 0 && past.length > 1) out += '<path d="' + d(past) + '" fill="none" stroke="url(#skG' + o.id + ')" stroke-width="' + (mini ? 5 : 9) + '" stroke-linecap="round" opacity=".22"></path><path d="' + d(past) + '" fill="none" stroke="url(#skG' + o.id + ')" stroke-width="' + (mini ? 1.6 : 2.4) + '" stroke-linecap="round"></path>';
      // arrow head showing the way it travels
      const m1 = all[Math.round(n * .74)], m2 = all[Math.round(n * .76)], ang = Math.atan2(m2[1] - m1[1], m2[0] - m1[0]), ah = mini ? 3 : 5;
      out += '<path d="M' + f(m2[0] - Math.cos(ang - .5) * ah) + ' ' + f(m2[1] - Math.sin(ang - .5) * ah) + 'L' + f(m2[0]) + ' ' + f(m2[1]) + 'L' + f(m2[0] - Math.cos(ang + .5) * ah) + ' ' + f(m2[1] - Math.sin(ang + .5) * ah) + '" fill="none" stroke="' + dim + '" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"></path>';
      if (!mini) out += '<path d="M' + f(b[0] - 13) + ' ' + f(b[1]) + 'H' + f(b[0] + 13) + 'M' + f(b[0]) + ' ' + f(b[1] - 13) + 'V' + f(b[1] + 13) + '" stroke="#ece8df" stroke-width=".8" opacity=".45"></path>';
      out += '<circle cx="' + f(b[0]) + '" cy="' + f(b[1]) + '" r="' + (mini ? 6 : 10) + '" fill="#3fe08a" opacity=".18"></circle><circle cx="' + f(b[0]) + '" cy="' + f(b[1]) + '" r="' + (mini ? 2.8 : 4.5) + '" fill="#ece8df" stroke="#3fe08a" stroke-width="' + (mini ? 1.4 : 2) + '"></circle>';
      return out;
    };
    const stops = o.times, svg = c => '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" style="display:block;overflow:visible">' + c + '</svg>';
    if (kind === 2) { // sky dome, seen from above: north at the top, east to the right, overhead in the middle
      const Rr = mini ? Math.min(W, H) / 2 - 4 : H / 2 - 16, cx = mini ? W / 2 : Rr + 22, cy = H / 2, XY = p => { const rr = (90 - p.el) / 90 * Rr; return [cx + rr * Math.sin(p.az * rad), cy - rr * Math.cos(p.az * rad)]; };
      let c = '<circle cx="' + f(cx) + '" cy="' + f(cy) + '" r="' + f(Rr) + '" fill="' + (dk ? 'rgba(236,232,223,.03)' : 'rgba(255,255,255,.35)') + '" stroke="' + dim + '" stroke-width="1"></circle>';
      [30, 60].forEach(e => { c += '<circle cx="' + f(cx) + '" cy="' + f(cy) + '" r="' + f((90 - e) / 90 * Rr) + '" fill="none" stroke="' + faint + '" stroke-dasharray="2 3"></circle>'; });
      c += '<path d="M' + f(cx - 3) + ' ' + f(cy) + 'h6M' + f(cx) + ' ' + f(cy - 3) + 'v6" stroke="' + dim + '"></path>';
      if (!mini) { c += T(cx, cy - Rr - 5, 'N') + T(cx + Rr + 9, cy + 3.5, 'E') + T(cx, cy + Rr + 13, 'S') + T(cx - Rr - 9, cy + 3.5, 'W') + T(cx + 4, cy - (60 / 90) * Rr * 0 - (30 / 90) * Rr + 3, '60°', 'start', faint.replace(/\.1[46]\)/, '.45)')) + T(cx + 4, cy - (60 / 90) * Rr + 3, '30°', 'start', faint.replace(/\.1[46]\)/, '.45)')); }
      c += trail(XY);
      if (!mini) { const x0 = cx + Rr + 34; [['APPEARS', stops[0], Lb.r + ' · low, 10° up'], ['HIGHEST', stops[1], Lb.h + ' · ' + Lb.he + '° up'], ['GONE', stops[2], Lb.g + ' · fades low']].forEach((s3, k) => { const y = 26 + k * 40; c += T(x0, y, s3[0], 'start') + '<text x="' + x0 + '" y="' + (y + 16) + '" font-family="Red Hat Display,sans-serif" font-size="15" font-weight="600" fill="' + ink + '">' + s3[1] + '</text>' + T(x0 + 48, y + 15, s3[2], 'start'); }); }
      return svg(c);
    }
    if (kind === 3) { // look cue: a compass dial with an arrow where to look now, and how high in degrees
      const Rr = mini ? Math.min(W, H) / 2 - 6 : H / 2 - 18, cx = mini ? W / 2 : Rr + 22, cy = H / 2, P = (az, rr) => [cx + rr * Math.sin(az * rad), cy - rr * Math.cos(az * rad)];
      let c = '<circle cx="' + f(cx) + '" cy="' + f(cy) + '" r="' + f(Rr) + '" fill="' + (dk ? 'rgba(236,232,223,.03)' : 'rgba(255,255,255,.35)') + '" stroke="' + faint + '"></circle>';
      for (let a = 0; a < 360; a += 15) { const big = a % 90 === 0, p1 = P(a, Rr), p2 = P(a, Rr - (big ? 6 : 3)); c += '<path d="M' + f(p1[0]) + ' ' + f(p1[1]) + 'L' + f(p2[0]) + ' ' + f(p2[1]) + '" stroke="' + (big ? dim : faint) + '" stroke-width="' + (big ? 1.4 : 1) + '"></path>'; }
      if (!mini) c += T(cx, cy - Rr + 17, 'N', 'middle', ink) + T(cx + Rr - 15, cy + 3.5, 'E') + T(cx, cy + Rr - 10, 'S') + T(cx - Rr + 15, cy + 3.5, 'W');
      // the sweep it makes around you, rise to set
      const sw = pts.map(p => P(p.az, Rr - (mini ? 9 : 14))), dsw = sw.map((p, k) => (k ? 'L' : 'M') + f(p[0]) + ' ' + f(p[1])).join('');
      c += '<path d="' + dsw + '" fill="none" stroke="url(#skP' + o.id + ')" stroke-width="' + (mini ? 3 : 5) + '" stroke-linecap="round" opacity=".8"></path><defs><linearGradient id="skP' + o.id + '" x1="0" x2="1"><stop offset="0" stop-color="#8fe0bd"></stop><stop offset=".5" stop-color="#8cc6ec"></stop><stop offset="1" stop-color="#b8a6e0"></stop></linearGradient></defs>';
      const tip = P(cur.az, Rr - (mini ? 12 : 22)), base1 = P(cur.az + 90, mini ? 3 : 5), base2 = P(cur.az - 90, mini ? 3 : 5);
      c += '<path d="M' + f(base1[0]) + ' ' + f(base1[1]) + 'L' + f(tip[0]) + ' ' + f(tip[1]) + 'L' + f(base2[0]) + ' ' + f(base2[1]) + 'Z" fill="#3fe08a"></path><circle cx="' + f(cx) + '" cy="' + f(cy) + '" r="' + (mini ? 3 : 5) + '" fill="#ece8df" stroke="#3fe08a" stroke-width="1.6"></circle>';
      if (!mini) {
        // how high: ten steps of 10° from the horizon to overhead, the current height lit
        const gx = cx + Rr + 30, gy0 = H - 18, gy1 = 18, fists = Math.round(cur.el / 10);
        for (let k = 0; k <= 9; k++) { const y = gy0 - (gy0 - gy1) * k / 9, on = k < Math.max(1, fists); c += '<rect x="' + f(gx) + '" y="' + f(y - 5) + '" width="14" height="9" rx="4" fill="' + (on ? '#3fe08a' : 'none') + '" stroke="' + (on ? '#3fe08a' : faint) + '" opacity="' + (on ? .85 : 1) + '"></rect>'; }
        c += T(gx + 7, gy0 + 15, 'height', 'middle');
        const tx = gx + 34, lines = q > 0 && q < 1 ? ['NOW', 'Look ' + this.compass(cur.az), Math.max(1, Math.round(cur.el)) + '° up'] : ['AT ' + stops[0], 'Look ' + Lb.r, 'low · 10° up'];
        c += T(tx, 34, lines[0], 'start') + '<text x="' + tx + '" y="62" font-family="Red Hat Display,sans-serif" font-size="24" font-weight="600" fill="' + ink + '">' + lines[1] + '</text>' + T(tx, 84, lines[2], 'start', ink);
        c += T(tx, 112, 'Peak ' + stops[1] + ' · gone ' + stops[2], 'start');
      }
      return svg(c);
    }
    // 01 horizon: a window onto the sky you see facing the pass. Ground and compass along the bottom, a height ruler up the side,
    // the path with numbered moments, and a key under it that reads like a sighting notice
    const ex = o.ox || 0, legH = mini ? 0 : 66, gH = mini ? 13 : 46, base = H - legH - gH, top = mini ? 3 : 16;
    const padL = mini ? 6 : 74, padR = mini ? 6 : 24, wrap = a => ((a % 360) + 540) % 360 - 180, half = Math.max(70, Math.min(125, Math.max(...pts.map(p => Math.abs(wrap(p.az - Lb.face)))) + 14));
    const X = az => padL + (wrap(az - Lb.face) + half) / (2 * half) * (W - padL - padR), Y = el => base - el / 90 * (base - top), XY = p => [X(p.az), Y(p.el)];
    const id = o.id, skyA = dk ? ['rgba(14,20,32,0)', 'rgba(16,24,38,.72)', 'rgba(34,52,70,.7)'] : ['rgba(226,220,240,0)', 'rgba(222,216,240,.55)', 'rgba(244,226,214,.75)'];
    const ground = dk ? '#0b0d0e' : '#d3cdc2', gInk = dk ? 'rgba(236,232,223,.86)' : '#2a2d2e', gDim = dk ? 'rgba(236,232,223,.46)' : 'rgba(29,32,33,.5)';
    let c = '<defs><linearGradient id="hS' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + skyA[0] + '"></stop><stop offset=".35" stop-color="' + skyA[1] + '"></stop><stop offset="1" stop-color="' + skyA[2] + '"></stop></linearGradient>'
      + '<radialGradient id="hW' + id + '" cx="' + f(X(Math.abs(wrap(Lb.sunAz - Lb.face)) < half ? Lb.sunAz : Lb.face + Math.sign(wrap(Lb.sunAz - Lb.face)) * half)) + '" cy="' + f(base) + '" r="' + f((W + 2 * ex) * .45) + '" gradientUnits="userSpaceOnUse" gradientTransform="translate(0 ' + f(base) + ') scale(1 .38) translate(0 ' + f(-base) + ')"><stop offset="0" stop-color="#f0a46e" stop-opacity="' + (dk ? .3 : .35) + '"></stop><stop offset="1" stop-color="#f0a46e" stop-opacity="0"></stop></radialGradient>'
      // the sky fades in from nothing at the top, so the chart has no edge against the page
      + '<linearGradient id="hF' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"></stop><stop offset=".5" stop-color="#fff" stop-opacity="1"></stop></linearGradient>'
      + '<mask id="hM' + id + '" maskUnits="userSpaceOnUse" x="' + (-ex) + '" y="0" width="' + (W + 2 * ex) + '" height="' + f(base + 6) + '"><rect x="' + (-ex) + '" y="0" width="' + (W + 2 * ex) + '" height="' + f(base + 6) + '" fill="url(#hF' + id + ')"></rect></mask></defs>';
    c += '<g mask="url(#hM' + id + ')"><rect x="' + (-ex) + '" y="0" width="' + (W + 2 * ex) + '" height="' + f(base + 6) + '" fill="url(#hS' + id + ')"></rect><rect x="' + (-ex) + '" y="0" width="' + (W + 2 * ex) + '" height="' + f(base + 6) + '" fill="url(#hW' + id + ')"></rect></g>';
    if (dk) { let sd = 7; const rn = () => (sd = (sd * 16807) % 2147483647) / 2147483647; for (let k = 0; k < (mini ? 10 : 46); k++) { const sx = -ex + rn() * (W + 2 * ex), sy = top + rn() * (base - top - 16), sr = .35 + rn() * (mini ? .4 : .8); c += '<circle cx="' + f(sx) + '" cy="' + f(sy) + '" r="' + f(sr) + '" fill="#ece8df" opacity="' + f(.2 + rn() * .55) + '"></circle>'; } }
    if (!mini) {
      // height in degrees above the horizon
      const rx = padL - 14; c += '<path d="M' + rx + ' ' + f(Y(0)) + 'V' + f(Y(90)) + '" stroke="' + gDim + '" stroke-width="1"></path>';
      for (let e2 = 10; e2 <= 90; e2 += 10) { const big = e2 % 30 === 0; c += '<path d="M' + (rx - (big ? 6 : 3)) + ' ' + f(Y(e2)) + 'H' + rx + '" stroke="' + gDim + '"></path>'; if (big && e2 < 90) c += '<path d="M' + padL + ' ' + f(Y(e2)) + 'H' + (W - padR) + '" stroke="' + (dk ? 'rgba(236,232,223,.07)' : 'rgba(29,32,33,.07)') + '"></path>'; }
      [[10, '10°'], [30, '30°'], [60, '60°']].forEach(([e2, l]) => { c += T(rx - 9, Y(e2) + 3.5, l, 'end', gInk); });
      c += T(rx + 6, Y(90) + 3.5, 'overhead', 'start', gDim);
    }
    // the ground: a low, quiet skyline, lit along its rim by the last of the twilight
    let gp = 'M' + (-ex) + ' ' + H; for (let x = -ex; x <= W + ex + 8; x += 8) gp += 'L' + x + ' ' + f(base + 1 - (mini ? .6 : 1.6) * (Math.sin(x * .021) + .6 * Math.sin(x * .067 + 1.3) + .35 * Math.sin(x * .19 + .4) + 1.2));
    gp += 'L' + (W + ex + 8) + ' ' + H + 'Z';
    c += '<path d="' + gp + '" fill="' + ground + '"></path><path d="' + gp.replace(/^M[^L]*L/, 'M').replace(/L[^L]*Z$/, '').replace(/L[-0-9.]+ [-0-9.]+$/, '') + '" fill="none" stroke="' + (dk ? 'rgba(236,232,223,.4)' : 'rgba(255,255,255,.95)') + '" stroke-width="1"></path>';
    // compass along the ground, with you in the middle facing south
    Array.from({ length: 16 }, (_, k) => [k * 22.5, cmp16(k * 22.5), k % 2 === 0 ? 1 : 0]).filter(([a2]) => Math.abs(wrap(a2 - Lb.face)) <= half).forEach(([a2, l, big]) => {
      const x = X(a2); if (x < padL - 4 || x > W - padR + 4) return;
      if (o.quiet) return;
      if (mini) { if (big && a2 % 90 === 0) c += '<text x="' + f(x) + '" y="' + f(base + 10) + '" font-family="Red Hat Mono,monospace" font-size="7" fill="' + gDim + '" text-anchor="middle">' + l + '</text>'; return; }
      c += '<path d="M' + f(x) + ' ' + f(base + 5) + 'v' + (big ? 5 : 3) + '" stroke="' + gDim + '"></path><text x="' + f(x) + '" y="' + f(base + 23) + '" font-family="' + (big ? 'Red Hat Display,sans-serif' : 'Red Hat Mono,monospace') + '" font-size="' + (big ? 13 : 9) + '" font-weight="' + (big ? 600 : 400) + '" fill="' + (big ? gInk : gDim) + '" text-anchor="middle">' + l + '</text>';
    });
    if (!mini) c += '<path d="M' + f(X(Lb.face) - 4) + ' ' + f(base + 37) + 'l4 -5l4 5" fill="none" stroke="' + gDim + '" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"></path>' + T(X(Lb.face) + 9, base + 37, 'YOU, FACING ' + cmp16(Lb.face), 'start', gDim);
    // nothing to see for now: the sky alone. No home yet: a path without a time, a name or a direction, because none of them is known
    if (!o.quiet) c += trail(XY); else if (o.quiet === 'ask') c += '<defs><linearGradient id="skP' + id + '" x1="0" x2="1"><stop offset="0" stop-color="#b8a6e0"></stop><stop offset=".5" stop-color="#8cc6ec"></stop><stop offset="1" stop-color="#8fe0bd"></stop></linearGradient></defs><path d="' + pts.map(XY).map((p, k) => (k ? 'L' : 'M') + f(p[0]) + ' ' + f(p[1])).join('') + '" fill="none" stroke="url(#skP' + id + ')" stroke-width="1.2" stroke-dasharray="1.5 3" stroke-linecap="round" opacity=".7"></path>';
    if (!mini) {
      // numbered moments on the path, and the key underneath that explains them
      const pk = pts.reduce((b, p, k) => p.el > pts[b].el ? k : b, 0), ms = [[pts[0], 1, 'APPEARS', stops[0], Lb.r + ' · 10° up'], [pts[pk], 2, 'HIGHEST', stops[1], Lb.h + ' · ' + Lb.he + '° up'], [pts[n], 3, 'GONE', stops[2], Lb.g + ' · fades low']];
      ms.forEach(([p, k]) => { const [x, y] = XY(p), ty = y - 17; c += '<path d="M' + f(x) + ' ' + f(y - 5) + 'V' + f(ty + 7) + '" stroke="' + gDim + '"></path><circle cx="' + f(x) + '" cy="' + f(ty) + '" r="7.5" fill="' + (dk ? '#14181a' : '#f4f1ea') + '" stroke="' + (k === 2 ? '#8fe0bd' : '#b8a6e0') + '" stroke-width="1.2"></circle><text x="' + f(x) + '" y="' + f(ty + 3.4) + '" font-family="Red Hat Display,sans-serif" font-size="9.5" font-weight="700" fill="' + gInk + '" text-anchor="middle">' + k + '</text>'; });
      const ly0 = H - legH + 14, L0 = Math.max(16, padL - 40), colW = (W - padR - L0) / 3;
      ms.forEach(([p, k, lab, tm, det2], j) => {
        const x0 = L0 + j * colW + 7; if (colW < 120) det2 = det2.replace(' up', '').replace('fades ', '');
        c += '<circle cx="' + f(x0) + '" cy="' + f(ly0 + 2) + '" r="6.5" fill="none" stroke="' + (k === 2 ? '#8fe0bd' : '#b8a6e0') + '" stroke-width="1.1"></circle><text x="' + f(x0) + '" y="' + f(ly0 + 5.2) + '" font-family="Red Hat Display,sans-serif" font-size="8.5" font-weight="700" fill="' + gInk + '" text-anchor="middle">' + k + '</text>';
        c += T(x0 + 12, ly0 + 5.5, lab, 'start', gDim) + '<text x="' + f(x0 - 6) + '" y="' + f(ly0 + 27) + '" font-family="Red Hat Display,sans-serif" font-size="18" font-weight="600" fill="' + gInk + '">' + tm + '</text>' + T(x0 - 6, ly0 + 43, det2, 'start', gDim);
      });
      if (q > 0 && q < 1) { const [bx, by] = XY(cur); c += T(bx + 10, by + 22, 'NOW · ' + this.compass(cur.az) + ' · ' + Math.max(1, Math.round(cur.el)) + '° up', 'start', '#8ff7bf'); }
    }
    return svg(c);
  },
  paintSky() {
    const a = this.skyArgs; if (!a) return;
    [[this.skyBigEl, false], [this.skyMiniEl, true]].forEach(([el, mini]) => {
      if (!el) return; const W = Math.round(el.clientWidth), H = Math.round(el.clientHeight); if (!W || !H) return;
      const q = mini ? 0 : a.q, quiet = mini ? a.quiet : '', k = [a.kind, W, H, Math.round(q * 400), a.dark, a.times.join(), this.pgK, quiet].join('|'); if (el.dataset.k === k) return; el.dataset.k = k;
      // big screens: draw at a reading size and let the picture scale up, so text and marks grow with the screen
      const sc = mini ? Math.max(1, Math.min(1.75, H / 84, W / 120)) : Math.max(1, Math.min(2.4, H / 290, W / 760));
      el.innerHTML = this.skySvg(quiet ? 1 : a.kind, Math.round(W / sc), Math.round(H / sc), q, { mini, quiet, dark: mini ? a.cardDark : true, times: a.times, id: mini ? 'm' : 'b' });
    });
  },
  drawLimb() {
    const cv = this.limbEl, p = this.lp; if (!cv || !this.tex || !p || travel.busy('now')) return;   // the planet is still on its way here
    const W0 = cv.clientWidth, H0 = cv.clientHeight; if (!W0 || !H0) return;
    // on a wide window the side panel floats over the right of the planet: centre and size it in the part left visible
    const pw = this.sideW();
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = Math.round(W0 * dpr), H = Math.round(H0 * dpr), Wv = Math.round((W0 - pw) * dpr);
    const sig = [W, H, Wv, p.lat, p.lon, Math.round(p.t / 6e5), p.dark].join('|'); if (sig === this.limbSig) return; this.limbSig = sig;
    const site = p.lat + ',' + p.lon, o = { lat: p.lat, lon: p.lon, t: p.t, dark: p.dark, rF: 1.4, top: Math.round(10 * dpr), padY: .3, relief: 14, s: dpr, vw: Wv };
    // I1: the first planet of an opening gathers out of its points; a new pad turns the planet to it; anything else
    // (a resize, the time, the look, coming back to Now) just draws. Reduced motion: the planet fades in.
    const motion = this.motionOn(), prev = this.limbO, moved = prev && prev.site !== site && prev.W === W && prev.H === H && prev.Wv === Wv;
    let mode = travel.on ? 'draw' : !prev && !this.gathered ? (motion ? 'gather' : 'fade') : moved && motion ? 'turn' : 'draw';
    this.limbO = { ...o, site, W, H, Wv };
    if (mode !== 'draw' && mode !== 'fade') { try { const host = cv.parentElement && cv.parentElement.parentElement; if (!this.fx || this.fx.host !== host) { this.fx && this.fx.remove(); this.fx = new LimbFX(host); } if (!this.fx.ensure(this.tex, this.TW, this.TH)) mode = 'draw'; } catch (e) { console.warn(e); mode = 'draw'; } }
    if (this.fx && mode === 'draw') this.fx.stop();
    const kept = this.limbKeep && this.limbKeep.sig === sig ? this.limbKeep : null, buf = kept ? null : new Uint8ClampedArray(W * H * 4), mem = {}, tok = this.limbTok = (this.limbTok || 0) + 1, ctx = cv.getContext('2d');
    let done = H, r = null, fxDone = mode === 'draw' || mode === 'fade', drawn = false;
    const pin = () => this.pinEl, lbl = () => this.padLblEl;
    if (mode === 'gather' || mode === 'turn') { cv.style.opacity = '0'; [pin(), lbl()].forEach(e => { if (e) e.style.opacity = '0'; }); if (!this.state.texOn) this.setState({ texOn: true }); }
    // the pin lands last: a small pearl drop onto the pad, then its name
    const land = () => {
      this.setState({ pad: r && r.pad ? { x: r.pad.x / dpr, y: r.pad.y / dpr } : null, texOn: true }, () => {
        const pe = pin(), le = lbl(); if (pe) pe.style.opacity = ''; if (le) le.style.opacity = '';
        if (mode === 'draw' || !motion) return;
        if (pe && pe.animate) pe.animate([{ transform: 'translateY(-16px) scale(.55)', opacity: 0 }, { transform: 'translateY(1.5px) scale(1.08)', opacity: 1, offset: .62 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.45,.05,.35,1)' });
        if (le && le.animate) le.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: 120, easing: 'cubic-bezier(.45,.05,.35,1)', fill: 'backwards' });
      });
    };
    // the drawn planet takes over once both it and the move are done
    const show = () => {
      if (tok !== this.limbTok || !fxDone || !r || done > 0 || drawn) return; drawn = true;
      cv.width = W; cv.height = H; if (!kept) this.limbKeep = { sig, r, img: new ImageData(buf, W, H) }; ctx.putImageData(this.limbKeep.img, 0, 0); travel.drawn('now');
      if (mode === 'fade') { cv.style.transition = 'none'; cv.style.opacity = '0'; void cv.offsetWidth; cv.style.transition = 'opacity .4s cubic-bezier(.45,.05,.35,1)'; cv.style.opacity = '1'; }
      else { cv.style.transition = ''; cv.style.opacity = ''; }
      if (mode === 'gather' || mode === 'turn') this.fx.fade(mode === 'turn' ? 160 : 220);
      land();
    };
    if (mode === 'fade' || travel.on) this.gathered = true;
    if (mode === 'gather') { this.gathered = true; this.fx.gather(o, W, H, () => { fxDone = true; show(); }); }
    else if (mode === 'turn') this.fx.turn(prev, o, W, H, () => { fxDone = true; show(); });
    const step = () => {
      if (tok !== this.limbTok || !this.tex) return;
      const end = performance.now() + 9;
      while (done > 0 && performance.now() < end) { const a = Math.max(0, done - 12); r = this.limbPx(this.tex, this.TW, this.TH, W, H, o, buf, a, done, mem); done = a; }
      if (done > 0) this.lr = requestAnimationFrame(step); else show();
    };
    cancelAnimationFrame(this.lr); if (kept) { r = kept.r; done = 0; show(); } else this.lr = requestAnimationFrame(step);
  },
  limbPx(tex, TW, TH, W, H, o, out, y0, y1, mem) {
    // draws rows y1-1 up to y0, bottom first; mem keeps the neighbouring row for screen-space edges
    out = out || new Uint8ClampedArray(W * H * 4); y0 = y0 == null ? 0 : y0; y1 = y1 == null ? H : y1; mem = mem || {};
    if (!mem.f || mem.f.length !== W) { mem.f = new Float32Array(W); mem.s = new Float32Array(W); mem.m = new Float32Array(W); mem.go = false; }
    const rad = Math.PI / 180;
    const dark = !!o.dark, R = o.rF * (o.vw || W), top = o.top, cx = (o.vw || W) / 2, cy = top + R;
    const v3 = (la, lo) => [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const nrm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
    const pla = o.lat * rad, plo = o.lon * rad, P = v3(pla, plo), Np = [-Math.sin(pla) * Math.cos(plo), -Math.sin(pla) * Math.sin(plo), Math.cos(pla)];
    const nyPad = (cy - (top + o.padY * (H - top))) / R, th = Math.asin(Math.min(.999, nyPad));
    const C = nrm([Math.cos(th) * P[0] - Math.sin(th) * Np[0], Math.cos(th) * P[1] - Math.sin(th) * Np[1], Math.cos(th) * P[2] - Math.sin(th) * Np[2]]);
    const U = nrm([Math.sin(th) * P[0] + Math.cos(th) * Np[0], Math.sin(th) * P[1] + Math.cos(th) * Np[1], Math.sin(th) * P[2] + Math.cos(th) * Np[2]]), Rv = cross(U, C);
    // the one light: upper left of the screen, toward the viewer
    const Lv = nrm([-.55, .62, .56]), L = [0, 1, 2].map(i => Lv[0] * Rv[i] + Lv[1] * U[i] + Lv[2] * C[i]);
    // the real sun at the given time
    const d = new Date(o.t), doy = (o.t - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5;
    const dec = 23.44 * Math.sin(2 * Math.PI * (284 + doy) / 365) * rad, sLon = -((d.getUTCHours() + d.getUTCMinutes() / 60) - 12) * 15 * rad, S = v3(dec, sLon);
    const samp = (u, v, ch) => { // bilinear, wraps in longitude
      let x = u * TW - .5, y = Math.min(TH - 1.001, Math.max(0, v * TH - .5)); x = ((x % TW) + TW) % TW;
      const x0 = x | 0, y0 = y | 0, x1 = (x0 + 1) % TW, y1 = Math.min(TH - 1, y0 + 1), fx = x - x0, fy = y - y0;
      const a = tex[(y0 * TW + x0) * 4 + ch], b = tex[(y0 * TW + x1) * 4 + ch], c = tex[(y1 * TW + x0) * 4 + ch], e = tex[(y1 * TW + x1) * 4 + ch];
      return ((a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + e * fx) * fy) / 255;
    };
    // Catmull-Rom over height and land mask together: smooth coasts and contour lines when the map is magnified
    let oH = 0, oM = 0;
    const bic = (u, v) => {
      let x = u * TW - .5, y = v * TH - .5; x = ((x % TW) + TW) % TW; if (y < 1) y = 1; if (y > TH - 3.001) y = TH - 3.001;
      const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, fx2 = fx * fx, fx3 = fx2 * fx, fy2 = fy * fy, fy3 = fy2 * fy;
      const a0 = (-fx3 + 2 * fx2 - fx) * .5, a1 = (3 * fx3 - 5 * fx2 + 2) * .5, a2 = (-3 * fx3 + 4 * fx2 + fx) * .5, a3 = (fx3 - fx2) * .5;
      const b0 = (-fy3 + 2 * fy2 - fy) * .5, b1 = (3 * fy3 - 5 * fy2 + 2) * .5, b2 = (-3 * fy3 + 4 * fy2 + fy) * .5, b3 = (fy3 - fy2) * .5;
      const xa = ((xi - 1 + TW) % TW) * 4, xb = xi * 4, xc = ((xi + 1) % TW) * 4, xd = ((xi + 2) % TW) * 4;
      let h = 0, m = 0;
      for (let j = 0; j < 4; j++) {
        const r = (yi - 1 + j) * TW * 4, w = j === 0 ? b0 : j === 1 ? b1 : j === 2 ? b2 : b3;
        h += w * (a0 * tex[r + xa] + a1 * tex[r + xb] + a2 * tex[r + xc] + a3 * tex[r + xd]);
        m += w * (a0 * tex[r + xa + 1] + a1 * tex[r + xb + 1] + a2 * tex[r + xc + 1] + a3 * tex[r + xd + 1]);
      }
      oH = h / 255; oM = m / 255;
    };
    // fine detail below one texel, fixed to the ground so it never swims
    const hs = (x, y) => { let q = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; q = Math.imul(q ^ (q >>> 13), 1274126177); return ((q ^ (q >>> 16)) & 1023) / 511.5 - 1; };
    const vn = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), a = hs(xi, yi), b = hs(xi + 1, yi), c = hs(xi, yi + 1), d = hs(xi + 1, yi + 1); return a + (b - a) * ux + (c - a + (d - c - b + a) * ux) * uy; };
    const mag = R * 2 * Math.PI / TW, w1 = Math.max(0, Math.min(1, (mag / 1.9 - 2.5) / 3)), w2 = Math.max(0, Math.min(1, (mag / 4.3 - 2.5) / 3));
    const det = (u, v) => { if (!w1) return 0; const x = u * TW, y = v * TH; return vn(x * 1.9, y * 1.9) * .62 * w1 + (w2 ? vn(x * 4.3 + 17, y * 4.3) * .38 * w2 : 0); };
    const ps = o.s || 1, pU = 1 / (R * 2 * Math.PI), pV = 1 / (R * Math.PI), kO = 3.6 * ps;
    const cl01 = x => x < 0 ? 0 : x > 1 ? 1 : x;
    const land = dark ? [.19, .2, .21] : [.966, .957, .937], sea = dark ? [.075, .086, .092] : [.835, .82, .784];
    const du = 1 / TW, dv = 1 / TH, sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    let pad = null;
    const L0 = L[0], L1 = L[1], L2 = L[2], S0 = S[0], S1 = S[1], S2 = S[2], lm = dark ? .5 : .8, lw = dark ? .3 : .42, tm = dark ? .55 : .75, fm = dark ? .12 : .14, fa = dark ? 0 : .06;
    const lipA = dark ? .14 : .22, shdA = dark ? .35 : .16, shsA = dark ? .3 : .13, hiC = dark ? .92 : 1, loC0 = dark ? 0 : .48, loC1 = dark ? 0 : .5;
    const fRow = mem.f, sRow = mem.s, mRow = mem.m;
    for (let y = y1 - 1; y >= y0; y--) {
      let fL = 0, sL = 0, mPrev = -1; const go = mem.go;
      const ny = (cy - (y + .5)) / R;
      for (let x = 0; x < W; x++) {
        const nx = (x + .5 - cx) / R, r2 = nx * nx + ny * ny, i = (y * W + x) * 4;
        if (r2 >= 1) { fRow[x] = 0; sRow[x] = 0; mRow[x] = -1; mPrev = -1; continue; }
        const edge = Math.min(1, (1 - Math.sqrt(r2)) * R + .5);
        const nz = Math.sqrt(1 - r2);
        const N0 = nx * Rv[0] + ny * U[0] + nz * C[0], N1 = nx * Rv[1] + ny * U[1] + nz * C[1], N2 = nx * Rv[2] + ny * U[2] + nz * C[2];
        const lat = Math.asin(N2 > 1 ? 1 : N2 < -1 ? -1 : N2), lon = Math.atan2(N1, N0), u = (lon / rad + 180) / 360, v = (90 - lat / rad) / 180;
        const sl = Math.sin(lat), cla = Math.cos(lat), cl = cla > .06 ? cla : .06, so = Math.sin(lon), co = Math.cos(lon);
        const E0 = -so, E1 = co, Nn0 = -sl * co, Nn1 = -sl * so, Nn2 = cla;
        bic(u, v); const dt = det(u, v), mask = oM + dt * .2, h = oH + dt * .0035 * (oH > .03 ? 1 : 0), k = o.relief;
        const wm = Math.max(mPrev >= 0 ? Math.abs(mask - mPrev) : 0, go && mRow[x] >= 0 ? Math.abs(mask - mRow[x]) : 0, .02); mPrev = mask; mRow[x] = mask;
        const sx = (samp(u + du, v, 0) - samp(u - du, v, 0)) * k / (2 * cl), sy = (samp(u, v - dv, 0) - samp(u, v + dv, 0)) * k / 2;
        let n0 = N0 - sx * E0 - sy * Nn0, n1 = N1 - sx * E1 - sy * Nn1, n2 = N2 - sy * Nn2; const nl = Math.hypot(n0, n1, n2); n0 /= nl; n1 /= nl; n2 /= nl;
        const dl = n0 * L0 + n1 * L1 + n2 * L2, dN = N0 * L0 + N1 * L1 + N2 * L2, isL = cl01((mask - .5) / wm + .5);
        const lu = (L0 * E0 + L1 * E1) / cl, lv = -(L0 * Nn0 + L1 * Nn1 + L2 * Nn2), ll = Math.hypot(lu, lv) || 1;
        const ou = lu / ll * pU * kO, ov = lv / ll * pV * kO;
        bic(u + ou, v + ov); const mL = oM + det(u + ou, v + ov) * .2; bic(u - ou, v - ov); const mD = oM + det(u - ou, v - ov) * .2;
        const inL = cl01((mL - .5) / wm + .5), inD = cl01((mD - .5) / wm + .5);
        const lf = dark ? (.62 + .6 * (dl > 0 ? dl : 0)) : (.74 + .3 * dl), sf = .95 + .06 * dN;
        const mul = (1 - isL * (1 - inD) * shdA) * (1 - (1 - isL) * inL * shsA), lip = isL * (1 - inL) * lipA;
        let r = (sea[0] * sf + (land[0] * lf - sea[0] * sf) * isL + lip) * mul, g = (sea[1] * sf + (land[1] * lf - sea[1] * sf) * isL + lip) * mul, b = (sea[2] * sf + (land[2] * lf - sea[2] * sf) * isL + lip) * mul;
        const f = h * 22.12, w = Math.max(Math.abs(f - fL), (go ? Math.abs(f - fRow[x]) : 0), 1e-4), fr = f - .5 - Math.floor(f - .5), dd = Math.abs(fr - .5) / w;
        let line = (1 - Math.max(0, Math.min(1, dd - .25))) * (h > .03 ? 1 : 0) * isL * Math.max(0, Math.min(1, 1.6 - w * 3)) * lw;
        fL = f; fRow[x] = f;
        const lc0 = dl > dN ? hiC : loC0, lc1 = dl > dN ? hiC : loC1;
        r += (lc0 - r) * line; g += (lc1 - g) * line; b += (lc1 - b) * line;
        const sd = N0 * S0 + N1 * S1 + N2 * S2, day = sm(-.1, .1, sd), veil = lm + (1 - lm) * day;
        r *= veil; g *= veil; b *= veil;
        const sw = Math.max(Math.abs(sd - sL), (go ? Math.abs(sd - sRow[x]) : 0), 1e-5), term = Math.max(0, 1 - Math.abs(sd) / (sw * 1.1)) * tm;
        sL = sd; sRow[x] = sd;
        const pc = Math.cos(lon * 3);
        r += (.86 + .1 * pc - r) * term; g += (.9 - g) * term; b += (.96 - .06 * pc - b) * term;
        const q = 1 - nz, fres = q * q * q, ph = dl * .6, fm1 = 1 - fm * fres, ff = fres * fa;
        r = r * fm1 + (.55 + .45 * Math.cos(6.283 * ph)) * ff; g = g * fm1 + (.55 + .45 * Math.cos(6.283 * (.33 + ph))) * ff; b = b * fm1 + (.55 + .45 * Math.cos(6.283 * (.67 + ph))) * ff;
        out[i] = r * 255; out[i + 1] = g * 255; out[i + 2] = b * 255; out[i + 3] = edge * 255;
      }
      mem.go = true;
    }
    // where the pad lands on screen
    const pp = [dot(P, Rv), dot(P, U), dot(P, C)];
    if (pp[2] > 0) pad = { x: cx + pp[0] * R, y: cy - pp[1] * R };
    return { px: out, pad, R, cx, cy };
  },
};
