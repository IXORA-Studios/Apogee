// The wide views as an engraved chart, after IXORA's "Light & Material" board: matte bodies on the page, and pearl lines
// that catch one light. Here the light is the real Sun, so the pearl always falls from where the Sun is.
//   Earth and the Moon: the lines are gravity itself, the effective potential in the frame that turns with the Moon
//   (the circular three-body problem), with the five Lagrange points. Worked out once, then only projected.
//   The solar system: the lines are the planets' orbits, and the Sun in the middle is the light.
const MU = .0121506;   // the Moon's share of the two masses
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export function phi(x, y) { const r1 = Math.hypot(x + MU, y), r2 = Math.hypot(x - 1 + MU, y); return -(1 - MU) / r1 - MU / r2 - (x * x + y * y) / 2; }
export function grad(x, y) { const r1 = Math.hypot(x + MU, y), r2 = Math.hypot(x - 1 + MU, y), a = (1 - MU) / (r1 * r1 * r1), b = MU / (r2 * r2 * r2); return [a * (x + MU) + b * (x - 1 + MU) - x, a * y + b * y - y]; }
/** the five points where a craft keeps its place, in the turning frame (1 = Earth to the Moon, origin at their balance point) */
export function lagrange() {
  const root = (lo, hi) => { const s = grad(lo, 0)[0] > 0; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if ((grad(m, 0)[0] > 0) === s) lo = m; else hi = m; } return (lo + hi) / 2; };
  return [[root(.5, 1 - MU - .02), 0], [root(1 - MU + .02, 2), 0], [root(-2, -.5), 0], [.5 - MU, Math.sqrt(3) / 2], [.5 - MU, -Math.sqrt(3) / 2]].map(([x, y], i) => ({ name: 'L' + (i + 1), x, y }));
}
export const EARTH_X = -MU, MOON_X = 1 - MU, FIELD = 1.95;

/** the contour lines: [{ hue, crit, p: Float32Array [x, y, ...] }], in the turning frame */
let F = null;
export function field() {
  if (F) return F;
  const L = lagrange(), top = phi(L[3].x, L[3].y), lv = [0, 1, 2].map(i => [phi(L[i].x, 0), 1]).concat([top - .003, top - .026, -1.55, -1.64, -1.7, -1.78, -1.88, -2.02, -2.2, -2.45, -2.8, -3.3, -4, -5].map(v => [v, 0]));
  const c = .02, n = Math.ceil(2 * FIELD / c) + 1, G = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) G[j * n + i] = Math.max(-9, phi(i * c - FIELD, j * c - FIELD));
  const out = [];
  lv.forEach(([v, crit], hue) => {
    // marching squares, joined through the grid edges they cross (h: along x, v: along y), so every line is one stroke
    const at = new Map(), link = new Map(), E = (i, j, d) => (j * n + i) * 2 + d;
    const pt = (k, a, b, i, j, d) => { if (!at.has(k)) { const t = (v - a) / (b - a); let x = (i + (d ? 0 : t)) * c - FIELD, y = (j + (d ? t : 0)) * c - FIELD; for (let q = 0; q < 2; q++) { const g = grad(x, y), m = g[0] * g[0] + g[1] * g[1]; if (m < 1e-3) break; const s = clamp((phi(x, y) - v) / m, -c, c); x -= s * g[0]; y -= s * g[1]; } at.set(k, [x, y]); } return k; };
    const join = (a, b) => { (link.get(a) || link.set(a, []).get(a)).push(b); (link.get(b) || link.set(b, []).get(b)).push(a); };
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const o = j * n + i, a = G[o], b = G[o + 1], d = G[o + n], e = G[o + n + 1], k = (a > v ? 8 : 0) | (b > v ? 4 : 0) | (e > v ? 2 : 0) | (d > v ? 1 : 0); if (k === 0 || k === 15) continue;
      const T = () => pt(E(i, j, 0), a, b, i, j, 0), B = () => pt(E(i, j + 1, 0), d, e, i, j + 1, 0), Lf = () => pt(E(i, j, 1), a, d, i, j, 1), R = () => pt(E(i + 1, j, 1), b, e, i + 1, j, 1);
      const m = { 1: [Lf, B], 2: [B, R], 3: [Lf, R], 4: [T, R], 5: [Lf, T, B, R], 6: [T, B], 7: [Lf, T], 8: [Lf, T], 9: [T, B], 10: [T, R, Lf, B], 11: [T, R], 12: [Lf, R], 13: [B, R], 14: [Lf, B] }[k];
      for (let q = 0; q < m.length; q += 2) join(m[q](), m[q + 1]());
    }
    const used = new Set(), walk = k => { const p = []; let cur = k, prev = -1; while (cur != null) { p.push(...at.get(cur)); used.add(cur); const nx = link.get(cur).find(x => x !== prev && !used.has(x)); prev = cur; if (nx == null) { if (p.length > 6 && link.get(cur).includes(k)) p.push(...at.get(k)); break; } cur = nx; } if (p.length > 6) out.push({ hue, crit, p: Float32Array.from(p) }); };
    for (const [k, l] of link) if (l.length === 1 && !used.has(k)) walk(k);
    for (const k of link.keys()) if (!used.has(k)) walk(k);
  });
  return (F = out);
}

const P3 = [[184, 166, 224], [127, 209, 174], [242, 180, 143]];
const pal = t => { const s = (t - Math.floor(t)) * 3, i = Math.floor(s), f = s - i, e = f * f * (3 - 2 * f), a = P3[i % 3], b = P3[(i + 1) % 3]; return a.map((x, k) => x + (b[k] - x) * e); };
/** Engraved lines on a canvas. lines: [{ hue, crit, a, q: [x, y, fade, ...] }] on screen; light: { x, y } on screen, z its height */
export function engrave(c, lines, light, z, dark, alpha) {
  const HB = 12, AB = 5, groove = [new Path2D(), new Path2D()], lip = new Path2D(), paths = []; let any = false;
  for (const l of lines) {
    const q = l.q; let cur = -1, pen = false;
    for (let i = 3; i < q.length; i += 3) {
      const x1 = q[i - 3], y1 = q[i - 2], x2 = q[i], y2 = q[i + 1], f = q[i + 2]; if (f < .03 || !(Math.abs(x2 - x1) + Math.abs(y2 - y1) < 400)) { cur = -1; pen = false; continue; }
      let vx = light.x - (x1 + x2) / 2, vy = light.y - (y1 + y2) / 2; const d = Math.hypot(vx, vy) || 1, l3 = Math.hypot(d, z), dx = x2 - x1, dy = y2 - y1, dl = Math.hypot(dx, dy) || 1, Lx = vx / l3, Ly = vy / l3, Lz = z / l3, s = -dy * Lx + dx * Ly >= 0 ? 1 : -1, nx = -dy / dl * s * .8, ny = dx / dl * s * .8;
      const ox = -vx / d * .8, oy = -vy / d * .8, g = groove[l.crit ? 1 : 0]; if (!pen) { g.moveTo(x1 + ox, y1 + oy); lip.moveTo(x1 - ox, y1 - oy); pen = true; } if (f > .5) { g.lineTo(x2 + ox, y2 + oy); lip.lineTo(x2 - ox, y2 - oy); } else pen = false; any = true;
      const hz = Lz + 1, hl = Math.hypot(Lx, Ly, hz), ndh = Math.max(0, (nx * Lx + ny * Ly + .6 * hz) / hl), fall = 1 / (1 + (d / z) * (d / z) * .55), a = Math.min(1, (Math.pow(ndh, 10) * 1.5 + .1) * fall) * f; if (a < .03) { cur = -1; continue; }
      const t = .17 * l.hue + 1.3 * (1 - (nx * Lx + ny * Ly + .6 * Lz)) + d * .0009, b = Math.floor(((t % 1) + 1) % 1 * HB) * AB + Math.min(AB - 1, Math.floor(a * AB));
      const P = paths[b] || (paths[b] = new Path2D()); if (b !== cur) P.moveTo(x1, y1); P.lineTo(x2, y2); cur = b;
    }
  }
  if (!any) return; c.save(); c.globalAlpha = alpha; c.lineCap = c.lineJoin = 'round'; c.setLineDash([]);
  c.lineWidth = 1; c.strokeStyle = dark ? 'rgba(0,0,0,.5)' : 'rgba(64,68,82,.24)'; c.stroke(groove[0]); c.lineWidth = 1.4; c.strokeStyle = dark ? 'rgba(0,0,0,.75)' : 'rgba(64,68,82,.4)'; c.stroke(groove[1]);
  c.lineWidth = 1; c.strokeStyle = dark ? 'rgba(255,255,255,.09)' : 'rgba(255,255,255,.75)'; c.stroke(lip); c.lineWidth = dark ? 1.3 : 1.6;
  paths.forEach((P, b) => { const col = pal((Math.floor(b / AB) + .5) / HB), al = (b % AB + .7) / AB, w = dark ? .35 : .25 * al; c.strokeStyle = 'rgba(' + col.map(x => Math.round(x + (255 - x) * w)).join(',') + ',' + al.toFixed(2) + ')'; c.stroke(P); });
  c.restore();
}
/** a matte body: lit from the light, its shadow falling away from it. sun: it is the light itself */
export function body(c, x, y, r, light, dark, alpha, sun) {
  let vx = light.x - x, vy = light.y - y; const d = Math.hypot(vx, vy) || 1; vx /= d; vy /= d; c.save(); c.globalAlpha = alpha;
  if (sun) { const g = c.createRadialGradient(x, y, r * .6, x, y, r * 5.5); g.addColorStop(0, dark ? 'rgba(255,236,206,.5)' : 'rgba(255,240,214,.95)'); g.addColorStop(1, 'rgba(255,236,206,0)'); c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 5.5, 0, 7); c.fill(); }
  else { c.shadowColor = dark ? 'rgba(0,0,0,.6)' : 'rgba(36,48,44,.3)'; c.shadowBlur = r * .75 * (c.getTransform().a || 1); c.shadowOffsetX = -vx * r * .42 * (c.getTransform().a || 1); c.shadowOffsetY = -vy * r * .42 * (c.getTransform().a || 1); }
  const k = sun ? 0 : r * .5, g = c.createRadialGradient(x + vx * k, y + vy * k, 0, x + vx * k * .3, y + vy * k * .3, r * 1.25), S = sun ? ['#fffdf6', '#ffe3b0', '#e6b260'] : dark ? ['#f4f1ea', '#aeb1ae', '#3c4041'] : ['#ffffff', '#eeebe5', '#cfcac0'];
  g.addColorStop(0, S[0]); g.addColorStop(.5, S[1]); g.addColorStop(1, S[2]); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
  c.shadowColor = 'transparent'; c.lineWidth = 1; c.strokeStyle = dark ? 'rgba(255,255,255,.18)' : 'rgba(255,255,255,.65)'; c.beginPath(); c.arc(x, y, Math.max(.5, r - .5), 0, 7); c.stroke(); c.restore();
}
