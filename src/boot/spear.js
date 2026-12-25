// The IXORA flower in 3D: sixteen machined blades on slate, drawn live in WebGL2. The approved mark of round 3 (L4, Spear),
// here for the app's start. Stage draws it into a canvas; its Life wakes it and lets it fall asleep.
// ---------------------------------------------------------------- forms and geometry
// All lengths in mark units: the core is 13 wide, a petal reaches 154 along its curve.
const TAU = Math.PI * 2, PI = Math.PI;
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const smax = (a, b, k) => .5 * (a + b + Math.sqrt((a - b) * (a - b) + k * k));

const FORMS = {
  // L4: two long blades over two short ones, all sixteen seated in the four sides of the core
  spear: { A: .68, Sharp: 1.2, Gap: 3, R0: 11, Base: .42, Curl: -.62, Twist: .8, T: 1.55, Cup: .35, Stag: .8, Lift: 8, Ground: -25, len: 158, wid: 36, joint: 1, piv: [[7.71, 1.485], [5.69, 3.50]] },
  // L6: the petals hang free of the core
  float: { A: 1.12, Sharp: 1.2, Gap: 3.2, R0: 12, Base: .3, Curl: -.35, Twist: 1.1, T: 1.55, Cup: .35, Stag: 1, Lift: 0, Ground: -22, len: 140, wid: 36, joint: 0 },
};
const ANG = [45, 135, 225, 315].map(a => a * PI / 180);

// outline of one blade as functions of the distance l from its pivot: centre line m, half width h, half thickness t (white side) and tb (graphite side)
function bladeShape(F, outer) {
  const L2 = (F.len - F.R0) * (outer ? F.Stag : 1), rp = F.joint ? F.piv[outer][0] : F.R0, off = F.R0 - rp, y0 = F.joint ? F.piv[outer][1] : 0;
  const rn = .80, tip = .70, g = F.Gap;
  const w = x => x <= 0 || x >= L2 ? 0 : F.wid * Math.pow(Math.sin(PI * Math.pow(x / L2, F.A)), F.Sharp);
  // round 2's outline, untouched from a third of the way out
  const r2 = l => { const W = w(l - off); return outer ? [.75 * W + g / 4, .25 * W - g / 4] : [.25 * W, .25 * W - g / 2]; };
  let tang = [0, 0]; if (F.joint) for (let l = off + 4; l < off + 40; l += .1) { const k = (r2(l)[0] - y0) / l; if (k > tang[0]) tang = [k, l]; }
  // near the core the petal narrows to a claw that points at the middle, as a real petal does
  const claw = l => { if (!F.joint) return r2(l); const x = l + rp, [m, h] = r2(l);
    if (outer) { const q = mix(y0 + tang[0] * l, m, sstep(tang[1] - 7, tang[1] + 5, l)); return [q, l < 0 ? rn : smax(h, rn + .072 * l, .05 + 1.0 * sstep(1.5, 11, l))]; }
    const yi = mix(y0 - rn, g / 2, sstep(0, 7.5, l)), yo = smax(m + h, y0 + rn + .15 * l, 1) - (smax(0, y0 + rn, 1) - y0 - rn) * (1 - sstep(0, 14, l)); return [(yi + yo) / 2, (yo - yi) / 2]; };
  const raw = l => { if (!F.joint) return r2(l); const k = sstep(18, 40, l), A = r2(l), B = claw(l); return [mix(B[0], A[0], k), mix(B[1], A[1], k)]; };
  // soft tip: a circle that continues the outline without a corner
  const lm = off + L2 * .45, find = (r, a, b) => { for (let i = 0; i < 60; i++) { const c = (a + b) / 2; (raw(c)[1] > r) ? a = c : b = c; } return a; };
  const lt = find(tip, lm, off + L2), e = .01, sl = (raw(lt)[1] - raw(lt - e)[1]) / e, sm = (raw(lt)[0] - raw(lt - e)[0]) / e, rc = tip * Math.sqrt(1 + sl * sl), xc = lt + sl * tip, lEnd = xc + rc;
  let l0 = -rn, lr = -1e9, xr = 0, rr = 0, sr = 0, mr = 0;
  if (!F.joint) { const r = 1.0; lr = find(r, lm, off); sr = (raw(lr + e)[1] - raw(lr)[1]) / e; mr = (raw(lr + e)[0] - raw(lr)[0]) / e; rr = r * Math.sqrt(1 + sr * sr); xr = lr + sr * r; l0 = xr - rr; }
  const ring = l => F.joint ? .16 * sstep(-.75, -.55, l) * (1 - sstep(.05, .25, l)) : 0;                                  // the collar the shell ends against
  const h = l => { if (l >= lt) return Math.sqrt(Math.max(0, rc * rc - (l - xc) * (l - xc))); if (l < lr) return Math.sqrt(Math.max(0, rr * rr - (l - xr) * (l - xr)));
    if (F.joint && l < 0) return Math.sqrt(Math.max(0, rn * rn - l * l)); return raw(l)[1] + ring(l); };
  const m = l => l > lt ? raw(lt)[0] + sm * (l - lt) : l < lr ? raw(lr)[0] + mr * (l - lr) : F.joint && l < 0 ? y0 + (outer ? tang[0] : .1) * l : raw(l)[0];
  const flat = l => sstep(1.1, 4.6, h(l)), body = l => F.T * (1 - Math.exp(-h(l) / 2.1));
  const base = l => { const H = h(l); return F.joint ? mix(H, Math.min(Math.max(body(l), Math.min(rn, H * .9)), H), sstep(2.0, 5.5, l)) : Math.min(body(l), H * .82); };
  const t = l => base(l) * mix(1, 1.42, flat(l)), tb = l => base(l) * mix(1, 1.28, flat(l)), p = l => mix(2, 2.75, flat(l)), pb = l => mix(2, 2.5, flat(l)), dish = l => 0;
  return { l0, l1: lEnd, len: lEnd, off, L2, h, m, t, tb, p, pb, dish, shell: F.joint ? .42 : l0 + 1.15, rp, outer };
}

// pick n+1 values between a and b so that they crowd where fs bends
function adaptive(a, b, n, fs, bend, N = 1600) {
  const c = [0]; let prev = null, sum = 0; const xs = [];
  for (let i = 0; i <= N; i++) xs.push(a + (b - a) * (.5 - .5 * Math.cos(PI * i / N)));
  const ang = xs.map((x, i) => fs.map(f => { const j = Math.max(1, Math.min(N - 1, i)); return Math.atan2(f(xs[j + 1]) - f(xs[j - 1]), xs[j + 1] - xs[j - 1]); }));
  for (let i = 1; i <= N; i++) { let d = (xs[i] - xs[i - 1]) / (b - a); for (let k = 0; k < fs.length; k++) d += bend * Math.abs(ang[i][k] - ang[i - 1][k]); sum += d; c.push(sum); }
  const out = []; let j = 0; for (let i = 0; i <= n; i++) { const t = sum * i / n; while (j < N - 1 && c[j + 1] < t) j++; const f = (t - c[j]) / Math.max(1e-12, c[j + 1] - c[j]); out.push(xs[j] + (xs[j + 1] - xs[j]) * clamp(f)); }
  out[0] = a; out[n] = b; return out;
}

// quarter of a section from the edge (a = h) to the middle (a = 0), nq + 1 points, crowded on the rolled edge
function quarter(h, t, p, nq) {
  const M = 90, A = [], B = [];
  for (let i = 0; i <= M; i++) { const s = i / M, th = PI / 2 * (s < .5 ? 2 * s * s : 1 - 2 * (1 - s) * (1 - s)); A.push(h * Math.pow(Math.max(0, Math.cos(th)), 2 / p)); B.push(t * Math.pow(Math.max(0, Math.sin(th)), 2 / 2.15)); }
  A[M] = 0; B[M] = t; const c = [0], per = h + t; let sum = 0, pa = PI / 2;
  for (let i = 1; i <= M; i++) { const da = A[i - 1] - A[i], db = B[i] - B[i - 1], an = Math.atan2(db, da); sum += Math.hypot(da, db) / per + .55 * Math.abs(an - pa); pa = an; c.push(sum); }
  const out = []; let j = 0; for (let i = 0; i <= nq; i++) { const g = sum * i / nq; while (j < M - 1 && c[j + 1] < g) j++; const f = clamp((g - c[j]) / Math.max(1e-12, c[j + 1] - c[j])); out.push([mix(A[j], A[j + 1], f), mix(B[j], B[j + 1], f)]); }
  out[0] = [h, 0]; out[nq] = [0, t]; return out;
}

// mesh of one blade in its own flat space. Vertex: l, a, b, e | nl, na, nb, h | m, m', s, s' | place on its light map
// e is the distance round the section from the blade's edge: positive on the graphite side, negative on the white side
function bladeMesh(S, nl, nq) {
  const ls = adaptive(S.l0, S.l1, nl, [S.h, l => S.m(l) * .6], .16), nv = nq * 4, P = [], E = [], H = [];
  for (const l of ls) {
    const h = Math.max(1e-3, S.h(l)), t = Math.max(1e-3, S.t(l)), q = quarter(h, t, S.p(l), nq), z = quarter(h, Math.max(1e-3, S.tb(l)), S.pb(l), nq), ds = S.dish(l), row = [], er = [], len = q => { let a = 0; return q.map((x, i) => i ? a += Math.hypot(x[0] - q[i - 1][0], x[1] - q[i - 1][1]) : 0); }, eq = len(q), ez = len(z);
    const bot = i => { const [a, b] = z[i], r = clamp(1 - Math.pow(a / (.74 * h), 2)); return b * (1 - ds * r * r); };
    for (let v = 0; v < nv; v++) { const k = v % nq, s = Math.floor(v / nq), i = s % 2 ? nq - k : k; // s: 0 top right, 1 top left, 2 bottom left, 3 bottom right
      const sx = s === 0 || s === 3 ? 1 : -1, top = s < 2; row.push([l, sx * (top ? q : z)[i][0], top ? q[i][1] : -bot(i)]); er.push(top ? -eq[i] : ez[i]); }
    P.push(row); E.push(er); H.push(h);
  }
  const vb = [], ix = [], n = ls.length, d = (f, l) => (f(l + .02) - f(l - .02)) / .04, st = l => Math.sqrt(1 + Math.pow(d(S.m, l), 2));
  for (let i = 0; i < n; i++) { const l = ls[i], m = S.m(l), m1 = d(S.m, l), s = st(l), s1 = (st(l + .05) - st(l - .05)) / .1;
    for (let v = 0; v <= nv; v++) { const j = v % nv, a = P[Math.max(0, i - 1)][j], b = P[Math.min(n - 1, i + 1)][j], c = P[i][(j + nv - 1) % nv], e = P[i][(j + 1) % nv];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [e[0] - c[0], e[1] - c[1], e[2] - c[2]];
      let N = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]].map(x => -x); const q = Math.hypot(...N) || 1; N = N.map(x => x / q);
      if (N[1] * P[i][j][1] + N[2] * P[i][j][2] < 0) N = N.map(x => -x); if (i === 0) N = [-1, 0, 0]; if (i === n - 1) N = [1, 0, 0];
      vb.push(l, P[i][j][1], P[i][j][2], E[i][j], N[0], N[1], N[2], H[i], m, m1, s, s1, i / (n - 1), v / nv); } }
  for (let i = 0; i < n - 1; i++) for (let v = 0; v < nv; v++) { const a = i * (nv + 1) + v, b = a + nv + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); }
  return { v: new Float32Array(vb), i: new Uint16Array(ix), stride: 14 };
}

// ---------------------------------------------------------------- the core: a square cap over a square hub with four sockets on each side
// static vertex: x y z part | nx ny nz e
function sweep(path, rho, nphi, part, out, closed) { // path: [r, z, e] from the middle outwards; rho(phi) is the outline of a unit "radius"
  const base = out.v.length / 8, n = path.length, pos = (i, k) => { const f0 = k / nphi * TAU, f = f0 + (rho.warp || 0) * Math.sin(4 * f0) / 4, [r, z] = path[i], q = rho(f, r); return [q[0], q[1], z]; };
  for (let i = 0; i < n; i++) for (let k = 0; k <= nphi; k++) { const p = pos(i, k), a = pos(Math.max(0, i - 1), k), b = pos(Math.min(n - 1, i + 1), k), c = pos(i, k - 1), d = pos(i, k + 1);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [d[0] - c[0], d[1] - c[1], d[2] - c[2]]; let N = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]]; const q = Math.hypot(...N);
    N = q > 1e-9 ? N.map(x => -x / q) : [0, 0, 1]; out.v.push(p[0], p[1], p[2], part, N[0], N[1], N[2], path[i][2] || 0); }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < nphi; k++) { const a = base + i * (nphi + 1) + k, b = a + nphi + 1; out.i.push(a, b, a + 1, a + 1, b, b + 1); }
}
// rounded square: half size s, corner radius c; r is the half size of one ring, corners scale with it
const rsq = (s, c) => { const o = (f, r) => { if (r <= 0) return [0, 0]; const cx = Math.cos(f), cy = Math.sin(f), ax = Math.abs(cx), ay = Math.abs(cy), rr = c * r / s, k = r - rr, hi = Math.max(ax, ay), lo = Math.min(ax, ay);
  const b = k * (ax + ay), q = lo / hi <= k / r ? r / hi : b + Math.sqrt(Math.max(0, b * b - 2 * k * k + rr * rr)); return [cx * q, cy * q]; }; o.warp = .62; return o; };
const arc = (cx, cz, r, a0, a1, n, e0 = 0) => Array.from({ length: n + 1 }, (_, i) => { const a = mix(a0, a1, i / n); return [cx + Math.cos(a) * r, cz + Math.sin(a) * r, e0]; });

const CORE = { half: 6.6, lens: 5.62, top: 7.5 };
// outline of the core for a form: the square, or one of the alternatives (round, turned by 45 degrees)
const outline = (F, s, c) => { if (F.core === 'round') return (f, r) => [Math.cos(f) * r * 1.06, Math.sin(f) * r * 1.06]; const q = rsq(s, c); if (F.core !== 'turned') return q; const t = (f, r) => { const [x, y] = q(f, r), k = Math.SQRT1_2; return [(x - y) * k, (x + y) * k]; }; t.warp = q.warp; return t; };
function coreMesh(lo, F = FORMS.spear) { // parts: 1 lens, 2 cap, 3 hub, 4 stem and foot; lo: few triangles, for shadows and for small pictures
  const o = { v: [], i: [] }, { half: H, lens: Q, top: Z } = CORE, sq = outline(F, H, 2.35), N = lo ? 32 : 96, D = lo ? 5 : 14, a = n => lo ? Math.max(2, n >> 2) : n;
  // the lens: a low dome of frosted glass that sits a hair below the rim
  const L = []; for (let i = 0; i <= D; i++) { const x = i / D, r = (Q - .16) * Math.sin(x * PI / 2); L.push([r, Z + .75 - 1.55 * Math.pow(r / Q, 3.2) - (i === D ? .25 : 0), r]); }
  sweep(L, sq, N, 1, o);
  // the cap: shut line, bright inner lip, flat rim, rolled edge, straight side, soft foot
  sweep([[Q - .2, Z - 1.1, 0], [Q + .02, Z - .95, 0], [Q + .05, Z - .22, 0], ...arc(Q + .16, Z - .11, .11, PI, PI / 2 - .12, a(5)), [Q + .34, Z - .03, 1], ...arc(H - .52, Z - .60, .52, PI / 2 - .22, 0, a(12), 2), [H, Z - 2.2, 3], [H - .02, 3.0, 3], ...arc(H - .42, 2.8, .4, 0, -PI / 2, a(5), 3), [H - 1.6, 2.38, 0], [2, 2.38, 0]], sq, N, 2, o);
  return o;
}
function hubMesh(F, lo) {
  const o = { v: [], i: [] }, H = CORE.half, N = lo ? 20 : 72, a = n => lo ? 2 : n, circ = (f, r) => [Math.cos(f) * r, Math.sin(f) * r];
  if (F.joint) {
    sweep([[0, 1.9, 0], [H - 1.5, 1.9, 0], ...arc(H - 1.5, 1.5, .4, PI / 2, 0, a(4)), [H - 1.1, -1.7, 0], ...arc(H - 1.6, -1.7, .5, 0, -PI / 2, a(4)), [2.2, -2.3, 0]], outline(F, H - 1.1, 1.8), N, 3, o);
    // sixteen sockets, four to a side: a short sleeve with a chamfered mouth
    const y = [-4.4, -1.55, 1.55, 4.4], R = 1.15, r = .86, x0 = H - 1.6, x1 = 6.3;
    const round = F.core === 'round', off = F.core === 'turned' ? PI / 4 : 0;
    for (let s = 0; s < 4; s++) for (const y0 of y) { const w = round ? (s + .5) * PI / 2 + (Math.abs(y0) > 3 ? 33.75 : 11.25) * Math.sign(y0) * PI / 180 : s * PI / 2 + off, t = round ? 0 : y0, c = Math.cos(w), d = Math.sin(w), b = o.v.length / 8, k = { v: [], i: [] };
      sweep([[R, x0, 0], [R, x1 - .22, 0], [R - .16, x1, 0], [r + .02, x1 - .06, 0], [r - .1, x1 - .5, 0], [.2, x1 - .9, 0]], circ, lo ? 7 : 20, 3, k);
      for (let i = 0; i < k.v.length; i += 8) { const [px, py, pz, pt, nx, ny, nz, e] = k.v.slice(i, i + 8), X = pz, Y = px + t, Z2 = py, NX = nz, NY = nx, NZ = ny; k.v.splice(i, 8, X * c - Y * d, X * d + Y * c, Z2, pt, -(NX * c - NY * d), -(NX * d + NY * c), -NZ, e); }
      o.v.push(...k.v); o.i.push(...k.i.map(q => q + b)); }
  } else sweep([[0, 2.4, 0], [3.4, 2.4, 0], ...arc(3.4, 1.9, .5, PI / 2, 0, a(4)), [3.9, -1, 0], [2.4, -2.2, 0]], circ, N, 3, o);
  // the stem that carries the light up from the stone, and its foot
  const g = F.Ground; sweep([[3.4, -1.9, 0], [3.1, -3.4, 0], [2.7, -7, 0], [2.6, g * .55, 0], [2.9, g + 7, 0], [3.7, g + 3.2, 0], [5.0, g + 1.1, 0], [5.9, g + .5, 0], ...arc(6.3, g + .22, .28, PI / 2, 0, a(3)), [6.6, g - .5, 0]], circ, N, 4, o);
  return o;
}
// ---------------------------------------------------------------- the stone: riven slate, made on the graphics chip once, no image files
const NOISE = `
uvec2 pcg(uvec2 v){v=v*1664525u+1013904223u;v.x+=v.y*1664525u;v.y+=v.x*1664525u;v^=v>>16u;v.x+=v.y*1664525u;v.y+=v.x*1664525u;v^=v>>16u;return v;}
vec2 gr(ivec2 i){float a=float(pcg(uvec2(i+ivec2(40000))).x>>16u)*(6.2831853/65536.);return vec2(cos(a),sin(a));}
float gn(vec2 p){vec2 q=floor(p);ivec2 i=ivec2(q);vec2 f=p-q,u=f*f*f*(f*(f*6.-15.)+10.);
 return 1.5*mix(mix(dot(gr(i),f),dot(gr(i+ivec2(1,0)),f-vec2(1,0)),u.x),mix(dot(gr(i+ivec2(0,1)),f-vec2(0,1)),dot(gr(i+ivec2(1,1)),f-vec2(1,1)),u.x),u.y);}
`;
// pass 1: height (16 bit, packed), tone, fleck. Lengths in mark units, so the grain keeps its size on every mark
const SLATE_H = `#version 300 es
precision highp float;precision highp int;in vec2 vQ;out vec4 o;uniform float uSpan;uniform float uSeed;${NOISE}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
void main(){vec2 p=vQ*uSpan*.5+uSeed;vec2 g=rot(.42)*p;               // g.x runs along the grain
 vec2 w=vec2(gn(p/83.),gn(p/83.+17.3))*17.+vec2(gn(p/27.+3.1),gn(p/27.+9.7))*4.6;
 vec2 rag=vec2(gn(p/9.+1.7),gn(p/9.+8.1))*.9+vec2(gn(p/4.2+2.7),gn(p/4.2+5.1))*.42+vec2(gn(p/1.9+4.),gn(p/1.9+6.6))*.26+vec2(gn(p/.8),gn(p/.8+3.))*.08; // the break is ragged, but it is one line
 float h=gn(g/vec2(190.,105.)+2.)*1.9+gn((g+w*.4)/vec2(70.,34.)+5.)*.40;   // the sheet is never quite flat
 float tone=0.,edge=0.,deep=0.,quiet=mix(.16,1.,smoothstep(40.,185.,length(vQ*uSpan*.5*vec2(.80,1.))));
 for(int k=0;k<6;k++){float fk=float(k),sc=mix(250.,150.,fract(fk*.618+.1));vec2 q=rot(.24*sin(fk*2.4+.5))*(g+w*(.8+.5*fract(fk*.37))+rag*(.8+.7*fract(fk*.7)));
  float f=gn(q/vec2(sc*1.9,sc*.66)+fk*13.7+uSeed*.013)+.07*gn(q/vec2(sc*1.1,sc*.45)+fk*7.9);
  float d=(f-(.16+.16*fract(fk*.77)))*sc*.56;                              // distance past the broken edge
  float A=mix(.34,.92,fract(fk*.53+.2)),lam=mix(26.,75.,fract(fk*.29+.4)),n1=gn(p/11.+fk*3.),n2=gn(p/17.+fk*5.);
  float d2=d-1.4-2.6*(.5+.5*n1),d3=d-6.5-5.*(.5+.5*n2);                    // thinner sheets behind it
  float v=A*(.62*smoothstep(0.,.55+.35*n1,d)*exp(-max(d,0.)/lam)+.20*smoothstep(0.,.6,d2)*exp(-max(d2,0.)/(lam*.7))+.15*smoothstep(0.,.5,d3)*exp(-max(d3,0.)/(lam*.6)));
  if(v>deep){deep=v;tone=(smoothstep(0.,.5,d)*exp(-max(d,0.)/(lam*1.6))+.4*smoothstep(0.,.5,d3)*exp(-max(d3,0.)/lam))*(.55-fract(fk*.41+.17));edge=exp(-abs(d-.25)/.6)*A;}} // the deepest break hides the others
 h-=deep*quiet;tone*=quiet;edge*=quiet;
 float m=0.,a=1.;vec2 q=g/vec2(26.,4.2)+w*vec2(.02,.05);for(int i=0;i<5;i++){float v=gn(q);m+=a*(i<2?v:.55-abs(v)*1.6);q=rot(.13)*q*vec2(1.9,2.1)+4.;a*=.55;}h+=m*.048*(1.+.6*gn(p/52.+8.)); // the fibrous skin of the split
 float cl=gn(p/60.+31.)*.55+gn(g/vec2(46.,11.)+w*.03)*.5+.34*gn(g/vec2(13.,1.9)+2.)+.22*gn(g/vec2(5.,.9)+7.);
 tone=.5+.10*cl+.17*tone-.06*edge;
 float H=clamp(h/8.+.5,0.,1.)*65535.;o=vec4(floor(H/256.)/255.,mod(floor(H),256.)/255.,clamp(tone,0.,1.),edge);}`;
// pass 2: slope, height, tone, with the crevices darkened
const SLATE_N = `#version 300 es
precision highp float;precision highp int;in vec2 vQ;out vec4 o;uniform highp sampler2D uT;uniform float uTexel;
float H(ivec2 i){ivec2 n=textureSize(uT,0);vec4 t=texelFetch(uT,clamp(i,ivec2(0),n-1),0);return((t.x*255.*256.+t.y*255.)/65535.-.5)*8.;}
void main(){ivec2 i=ivec2(gl_FragCoord.xy);float c=H(i),l=H(i+ivec2(-1,0)),r=H(i+ivec2(1,0)),d=H(i+ivec2(0,-1)),u=H(i+ivec2(0,1));
 float cav=0.;for(int k=0;k<12;k++){float a=float(k)*2.4,q=2.+float(k)*.9;cav+=clamp((H(i+ivec2(round(vec2(cos(a),sin(a))*q)))-c)/(q*uTexel)*1.4,-.25,1.);}
 vec4 t=texelFetch(uT,i,0);vec2 s=vec2(r-l,u-d)/(2.*uTexel);
 o=vec4(clamp(s*.5+.5,0.,1.),clamp(c/8.+.5,0.,1.),clamp(t.z*(1.-.42*clamp(cav/12.,-.2,1.)),0.,1.));}`;
// the grain you only see up close: a small tile, slopes and flecks
const SLATE_D = `#version 300 es
precision highp float;precision highp int;in vec2 vQ;out vec4 o;${NOISE}
vec2 gT(ivec2 i,int n){return gr(((i%n)+n)%n+n*7);}
float gnT(vec2 p,int n){vec2 q=floor(p);ivec2 i=ivec2(q);vec2 f=p-q,u=f*f*f*(f*(f*6.-15.)+10.);
 return 1.5*mix(mix(dot(gT(i,n),f),dot(gT(i+ivec2(1,0),n),f-vec2(1,0)),u.x),mix(dot(gT(i+ivec2(0,1),n),f-vec2(0,1)),dot(gT(i+ivec2(1,1),n),f-vec2(1,1)),u.x),u.y);}
float H(vec2 p){float h=0.,a=1.;int n=46;for(int k=0;k<4;k++){vec2 q=k<2?vec2(p.x*float(n)*.5,p.y*float(n)):p*float(n);float v=gnT(q,n);h+=a*(k==1?.8-1.8*abs(v):v);n*=2;a*=.62;}return h;}
void main(){vec2 p=vQ*.5+.5;float e=1./1024.;float c=H(p);vec2 s=vec2(H(p+vec2(e,0))-H(p-vec2(e,0)),H(p+vec2(0,e))-H(p-vec2(0,e)))/(2.*e);
 float fl=smoothstep(.50,.72,gnT(p*150.,150))*step(.55,float(pcg(uvec2(floor(p*150.)+500.)).y>>16u)/65536.);
 o=vec4(clamp(s/420.+.5,0.,1.),clamp(c*.22+.5,0.,1.),fl);}`;

// what every pixel of the stone asks for: slope, tone, and a short walk towards the lamp for the shadow of each edge
const STONE = `
uniform sampler2D uSl,uSd;uniform float uSpan,uFineK;
const mat2 GRAIN=mat2(.9131,.4078,-.4078,.9131);
void stone(vec2 g,vec2 Lxy,float rake,float lod,out vec2 sl,out float hh,out float tone,out float fleck,out float ms){
 vec2 uv=g/uSpan+.5;vec4 s=texture(uSl,uv,lod);vec2 q=GRAIN*g;vec4 d=texture(uSd,q/40.,lod),e=texture(uSd,q.yx/13.7+.37,lod);
 vec2 ds=((d.xy-.5)*.50+(e.yx-.5)*.30)*uFineK;sl=(s.xy-.5)*2.+vec2(dot(GRAIN[0],ds),dot(GRAIN[1],ds));hh=(s.z-.5)*8.;tone=mix(.52,1.48,s.w)*(1.+(d.z-.5)*.34+(e.z-.5)*.16);fleck=d.w;
 float o=0.;for(int i=0;i<5;i++){float t=.55+float(i)*float(i)*.34+float(i)*.5;float h=(textureLod(uSl,uv+Lxy*t/uSpan,lod+1.).z-.5)*8.;o=max(o,(h-hh-t*rake)*1.9/(1.+.25*t));}ms=1.-clamp(o,0.,.85);}
`;
// ---------------------------------------------------------------- the renderer
// One lamp is drawn as NK shadow maps spread over its face, so shadows are sharp where things touch and widen with distance.
// The sky is NS more maps, which gives real occlusion between blades. Everything is drawn in linear light and resolved with 4x MSAA.
const HEAD = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;precision highp sampler2DShadow;
`;
const BLADE = `
uniform sampler2D uSk;uniform vec4 uBp[16],uBq[16],uF;uniform vec3 uTy;uniform int uId[8];const float K=15.;
int bid(){return uId[gl_InstanceID];}
void blade(vec4 A,vec3 n,vec4 C,float h,int id,out vec3 P,out vec3 N,out vec3 T,out float u){
 float sg=(id&3)<2?-1.:1.,len=uTy.x,l=A.x;u=clamp(l/len,0.,1.);float x=min(u*K,K-.001);int i=int(x);float f=x-float(i);
 vec4 n0=texelFetch(uSk,ivec2(i,id),0),n1=texelFetch(uSk,ivec2(i+1,id),0);float seg=len/K,d=n1.z-n0.z,th=n0.z+d*f,k1=d/seg;
 vec2 c=abs(d)>1e-3?n0.xy+seg/d*vec2(sin(th)-sin(n0.z),cos(n0.z)-cos(th)):n0.xy+seg*f*vec2(cos(n0.z+.5*d*f),sin(n0.z+.5*d*f));
 float ct=cos(th),st=sin(th);if(l<0.){c+=l*vec2(ct,st);k1=0.;}
 float ws=mix(n0.w,n1.w,f),ws1=(n1.w-n0.w)/seg,wa=mix(1.,ws,smoothstep(.9,3.,h)),iu=1.-u;vec4 q=uBp[id];
 float ph=iu*iu*q.x+2.*u*iu*q.y+u*u*q.z+uF.z*(u-.5),p1=l<0.?0.:(2.*iu*(q.y-q.x)+2.*u*(q.z-q.y)+uF.z)/len,cs=cos(ph),sn=sin(ph);
 float s=C.z,a=A.y*wa/s,b=A.z,m=uTy.z+(C.x-uTy.z)*ws,m1=C.y*ws+(C.x-uTy.z)*ws1,t=clamp(u/.35,0.,1.),lf=-uF.y*uBq[id].y;
 float t9=clamp((u-.42)/.5,0.,1.),z0=uF.x*m*m+lf*(t*t*(3.-2.*t)+.62*t9*t9*(3.-2.*t9)),z1=2.*uF.x*m*m1+lf*(6.*t*(1.-t)/(.35*len)+.62*6.*t9*(1.-t9)/(.5*len)),ya=a*cs-b*sn,za=a*sn+b*cs,Y=m+s*ya,Z=za+z0;
 vec3 Pl=vec3(1.-k1*Z,m1+C.w*ya-s*p1*za,p1*ya+z1),Pa=vec3(0.,cs,sn/s),Pb=vec3(0.,-s*sn,cs);
 vec3 M=n.x*cross(Pa,Pb)+n.y*cross(Pb,Pl)+n.z*cross(Pl,Pa);
 float r=uTy.y+c.x-st*Z;vec3 p=vec3(r,sg*Y,c.y+ct*Z);N=vec3(M.x*ct-M.z*st,sg*M.y,M.x*st+M.z*ct);T=vec3(Pl.x*ct-Pl.z*st,sg*Pl.y,Pl.x*st+Pl.z*ct);
 float an=.78539816+1.57079633*float(id>>2),ca=cos(an),sa=sin(an);mat2 R=mat2(ca,sa,-sa,ca);p.xy=R*p.xy;N.xy=R*N.xy;T.xy=R*T.xy;P=p;}
`;
const SKYF = `
uniform sampler2DShadow uSh;uniform vec4 uMX[NL],uMY[NL],uMZ[NL],uTi[NL];uniform float uBias;
float tap(int j,vec3 P){vec4 p=vec4(P,1.);vec2 u=vec2(dot(uMX[j],p),dot(uMY[j],p));if(any(lessThan(u,vec2(.002)))||any(greaterThan(u,vec2(.998))))return 1.;return textureLod(uSh,vec3(uTi[j].xy+u*uTi[j].zw,min(dot(uMZ[j],p),.9995)-uBias),0.);}
`;
const SKYV = `
uniform vec4 uSkD[NS],uSkC[NS];uniform vec3 uFloor;
vec4 sky(vec3 P,vec3 N){vec3 e=vec3(0);float o=0.,w=1e-4;vec3 q=P+N*1.1;
 for(int j=0;j<NS;j++){vec3 d=uSkD[j].xyz;float k=max(dot(N,d)*.92+.08,0.)*uSkD[j].w;if(k<=0.)continue;vec3 a=normalize(cross(d,vec3(.31,.17,.93))),b=cross(d,a);
  float v=.25*(tap(NK+j,q+(a+b)*1.5)+tap(NK+j,q+(a-b)*1.5)+tap(NK+j,q-(a+b)*1.5)+tap(NK+j,q+(b-a)*1.5));e+=uSkC[j].rgb*(k*v);o+=k*v;w+=k;}
 float ao=o/w;e+=uFloor*(.5-.5*N.z)*(.35+.65*ao);return vec4(e,ao);}
`;
// each blade owns a tile of 64 x 32 texels in a small atlas: the light of the sky on every part of it, worked out once per frame
const TILE = `vec2 tile(vec2 m,int id){return (vec2(float(id%4),float(id/4))+(m*vec2(63.,31.)+.5)/vec2(64.,32.))*.25;}
`;
const VS_BLADE = HEAD + BLADE + TILE + `
layout(location=0)in vec4 a0;layout(location=1)in vec4 a1;layout(location=2)in vec4 a2;layout(location=3)in vec2 a3;uniform mat4 uVP;
out vec3 vP,vT;centroid out vec3 vN;out vec4 vA;centroid out vec4 vC;centroid out vec2 vM;flat out int vId;out float vU;
void main(){int id=bid();vec3 P,N,T;float u;blade(a0,a1.xyz,a2,a1.w,id,P,N,T,u);vP=P;vN=normalize(N);vT=T;vA=vec4(a0.xyw,a1.w);vC=vA;vU=u;vId=id;vM=tile(a3,id);gl_Position=uVP*vec4(P,1.);}`;
const VS_BAKE = HEAD + BLADE + TILE + `
layout(location=0)in vec4 a0;layout(location=1)in vec4 a1;layout(location=2)in vec4 a2;layout(location=3)in vec2 a3;out vec3 vP,vN;
void main(){int id=bid();vec3 P,N,T;float u;blade(a0,a1.xyz,a2,a1.w,id,P,N,T,u);vP=P;vN=N;gl_Position=vec4(tile((a3-.5)*1.004+.5,id)*2.-1.,0.,1.);}`;
const FS_BAKE = HEAD + SKYF + SKYV + `in vec3 vP,vN;out vec4 o;void main(){o=sky(vP,normalize(vN));}`;
const VS_STAT = HEAD + `
layout(location=0)in vec4 a0;layout(location=1)in vec4 a1;uniform mat4 uVP;uniform vec3 uCore;out vec3 vP;centroid out vec3 vN;out float vE;flat out int vPt;
void main(){vec3 P=a0.xyz;int pt=int(a0.w+.5);if(pt<3)P+=uCore;vP=P;vN=a1.xyz;vE=a1.w;vPt=pt;gl_Position=uVP*vec4(P,1.);}`;
const VS_GROUND = HEAD + `layout(location=0)in vec2 aP;uniform mat4 uVP;uniform float uGround;out vec3 vP;void main(){vP=vec3(aP*1500.,uGround);gl_Position=uVP*vec4(vP,1.);}`;
const VS_FULL = `#version 300 es
in vec2 aP;out vec2 vQ;void main(){vQ=aP;gl_Position=vec4(aP,0.,1.);}`;
const VS_SHB = HEAD + BLADE + `layout(location=0)in vec4 a0;layout(location=1)in vec4 a1;layout(location=2)in vec4 a2;uniform vec4 uX,uY,uZ;
void main(){vec3 P,N,T;float u;blade(a0,a1.xyz,a2,a1.w,bid(),P,N,T,u);vec4 p=vec4(P,1.);gl_Position=vec4(vec3(dot(uX,p),dot(uY,p),dot(uZ,p))*2.-1.,1.);}`;
const VS_SHS = HEAD + `layout(location=0)in vec4 a0;uniform vec4 uX,uY,uZ;uniform vec3 uCore;void main(){vec3 P=a0.xyz;if(a0.w<2.5)P+=uCore;vec4 p=vec4(P,1.);gl_Position=vec4(vec3(dot(uX,p),dot(uY,p),dot(uZ,p))*2.-1.,1.);}`;
// light from inside the bud: every blade is thrown onto the stone from a point between the petals
const VS_CK = HEAD + BLADE + `layout(location=0)in vec4 a0;layout(location=1)in vec4 a1;layout(location=2)in vec4 a2;uniform vec3 uFrom;uniform vec4 uRect;uniform float uGround;
void main(){vec3 P,N,T;float u;blade(a0,a1.xyz,a2,a1.w,bid(),P,N,T,u);float w=uFrom.z-P.z;gl_Position=vec4(((uFrom.xy-uRect.xy)*w+(P.xy-uFrom.xy)*(uFrom.z-uGround))/uRect.zw,0.,w);}`;
const FS_NONE = `#version 300 es
precision mediump float;out vec4 o;void main(){o=vec4(0);}`;

// ground maps: how much of the lamp and of the sky each piece of stone can see
const FS_GMAP = HEAD + SKYF + `in vec2 vQ;out vec4 o;uniform vec4 uRect;uniform float uGround;uniform sampler2D uCk;uniform vec4 uIn;
void main(){vec2 g=uRect.xy+vQ*uRect.zw;vec3 P=vec3(g,uGround+.1);float a=0.;for(int j=0;j<NK;j++){float t=float(j)*2.39996;vec3 o1=vec3(cos(t),sin(t),0.)*1.25;a+=(tap(j,P+o1)+tap(j,P-o1)+tap(j,P+o1.yxz*vec3(-1,1,1)))*.33333;}
 float c=1.;if(uIn.w>.001){c=0.;float r=.35+length(g)*.045;for(int i=0;i<12;i++){float f=sqrt((float(i)+.5)/12.)*r,t=float(i)*2.39996;c+=dot(textureLod(uCk,vQ*.5+.5+vec2(cos(t),sin(t))*f/(2.*uRect.zw),0.),vec4(.25));}c/=12.;}
 o=vec4(a/float(NK),0.,c,1.);}`;
const FS_GAO = HEAD + SKYF + `in vec2 vQ;out vec4 o;uniform vec4 uRect;uniform float uGround;uniform vec4 uSkD[NS],uSkC[NS];
void main(){vec3 P=vec3(uRect.xy+vQ*uRect.zw,uGround+.1),e=vec3(0);float w=0.;for(int j=0;j<NS;j++){vec3 d=uSkD[j].xyz,a=normalize(cross(d,vec3(.31,.17,.93))),b=cross(d,a);float k=d.z*uSkD[j].w,r=7./(d.z+.12),v=0.;
  for(int i=0;i<10;i++){float f=sqrt((float(i)+.5)/10.)*r,t=float(i)*2.39996+float(j);v+=tap(NK+j,P+(a*cos(t)+b*sin(t))*f);}e+=uSkC[j].rgb*(k*v*.1);w+=k;}o=vec4(e,1.);}`;

const LIGHTS = `
uniform vec3 uEye,uL,uLX,uLY,uKey,uSkyA,uSkyB,uFloorR,uGc;uniform vec4 uG[NG];uniform int uGn;uniform vec4 uIn;uniform float uDark,uSp;
float mx(vec3 c){return max(c.r,max(c.g,c.b));}float sq(float x){return x*x;}
float cov(float d,float hw,float w){return clamp((hw-d)/w+.5,0.,1.)-clamp((-hw-d)/w+.5,0.,1.);}
vec3 room(vec3 R,float ro){float s=.05+.42*ro;return mix(uFloorR,mix(uSkyA,uSkyB,smoothstep(-.1,1.,R.z)),smoothstep(-s,s,R.z+.05));}
float lamp(vec3 R,float ro){float d=dot(R,uL);vec2 q=abs(vec2(dot(R,uLX),dot(R,uLY)))/max(d,.04);float f=.05+ro*.95;vec2 b=vec2(1.)-smoothstep(vec2(.34-f*.5),vec2(.34+f),q);return d<=0.?0.:b.x*b.y*1.15/((.34+f*.45)*(.34+f*.45));}
float sheen(vec3 N,vec3 V,float p){return pow(max(dot(N,normalize(uL+V)),0.),p);}
// the green light: a chain of points along every lit blade
void green(vec3 P,vec3 N,vec3 V,float ro,float wrap,out vec3 dif,out vec3 spe){float e=0.,s=0.,pw=mix(40.,8.,ro);
 for(int i=0;i<NG;i++){if(i>=uGn)break;vec3 d=uG[i].xyz-P;float r2=dot(d,d);vec3 l=d*inversesqrt(r2);float a=uG[i].w/(r2+26.);e+=a*max((dot(N,l)+wrap)/(1.+wrap),0.);s+=a*pow(max(dot(N,normalize(l+V)),0.),pw)*(pw+8.)*.04;}
 if(uIn.w>.001){vec3 d=uIn.xyz-P;float r2=dot(d,d);vec3 l=d*inversesqrt(r2);float a=uIn.w/(r2+40.);e+=a*max((dot(N,l)+wrap)/(1.+wrap),0.);s+=a*pow(max(dot(N,normalize(l+V)),0.),pw)*(pw+8.)*.03;}
 dif=uGc*e;spe=uGc*s;}
vec4 pack(vec3 c,float e){c=clamp(c,0.,40.);return vec4(c/(1.+mx(c)),clamp(e,0.,1.));}
float hash(vec2 p){uvec2 q=uvec2(ivec2(floor(p))+ivec2(20000));q=q*1664525u+1013904223u;q.x+=q.y*1664525u;q.y+=q.x*1664525u;q^=q>>16u;q.x+=q.y*1664525u;return float(q.x>>16u)/65535.;}
float vn(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
`;
const GLASS = `
vec3 glass(float core,float halo,float base,float nv,float g){ // light inside frosted glass: white-hot in the middle, green where it spreads
 vec3 c=vec3(.003,.235,.080)*base+vec3(.045,.80,.335)*halo+vec3(.60,1.,.76)*core;return c*(.70+.45*nv)*g;}
`;
const FS_BLADE = HEAD + SKYF + LIGHTS + GLASS + `
in vec3 vP,vT;centroid in vec3 vN;in vec4 vA;centroid in vec4 vC;centroid in vec2 vM;flat in int vId;in float vU;out vec4 o;uniform sampler2D uAmb;uniform vec4 uBq[16];uniform vec3 uTy;uniform float uShell,uJoint;uniform sampler2D uNum;uniform vec4 uPu; // flow, width, gain, level
void main(){vec4 vAm=textureLod(uAmb,vM,0.);vec3 N=normalize(vN),V=normalize(uEye-vP);float l=vC.x,a=vC.y,e=vC.z,h=max(vC.w,.02);
 vec3 dx=dFdx(vP),dy=dFdy(vP);float px=max(length(dx),length(dy));                  // size of a pixel in mark units
 float we=max(min(fwidth(vA.z),3.),1e-4),wl=max(fwidth(vA.x),1e-4),wa=max(fwidth(vA.y),1e-4),near=clamp(1.6-px*4.5,0.,1.),fine=clamp(1.5-px*11.,0.,1.),close=clamp(1.7-px*7.6,0.,1.);
 vec3 r1=cross(dy,N),r2=cross(N,dx);float sd=sign(dot(dx,r1));vec3 S=(r1*dFdx(vA.z)+r2*dFdy(vA.z))*sd,A=(r1*dFdx(vA.y)+r2*dFdy(vA.y))*sd,L=(r1*dFdx(vA.x)+r2*dFdy(vA.x))*sd;S/=max(length(S),1e-6);A/=max(length(A),1e-6);L/=max(length(L),1e-6);
 float g=uBq[vId].x,fill=uBq[vId].z;
 // parts: white shell, shut line, graphite core, neck
 float eS=1.18*smoothstep(.35,3.4,h),q=e-eS,gra=clamp(q/we+.5,0.,1.),sh=l-(uShell+.55*(a*a)/(h*h)),nk=clamp(.5-sh/wl,0.,1.);
 float gw=.125,gv=cov(q,gw,we)*smoothstep(-.3,.6,sh)*smoothstep(.55,1.6,h)+cov(sh,gw*1.15,wl);gv=min(gv,1.);
 float t1=exp(-sq((abs(q)-gw-.05)/.17))*sign(q)*smoothstep(.55,1.6,h)*step(0.,sh),t2=exp(-sq((abs(sh)-gw-.05)/.17))*sign(sh);
 N=normalize(N-S*t1*.62*near-L*t2*.55*near*step(0.,h-.2));
 // the light guide: a strip of dark glass let into the graphite side
 float gh=.46*smoothstep(1.4,3.,h),gd=cov(a,gh,wa)*gra*smoothstep(1.6,2.4,sh)*smoothstep(1.5,2.4,h)*step(.01,gh)*close,gl=exp(-sq((abs(a)-gh-.09)/.10))*gra*step(.01,gh)*smoothstep(1.6,2.4,sh)*sign(a);
 N=normalize(N+A*gl*.42*close);
 vec3 Nm=N;
 // surface: a satin ceramic grain, and fine lengthwise machining on the graphite
 if(fine>0.){float n1=vn(vec2(l,a)*vec2(13.,13.)+float(vId)*7.),n2=vn(vec2(l*1.1,a*46.)+float(vId)*3.);Nm=normalize(N+(A*(mix(n1,n2,gra)-.5)*mix(.045,.10,gra)+L*(vn(vec2(l,a)*13.+31.)-.5)*.045*(1.-gra))*fine);}
 float nv=clamp(dot(Nm,V),.06,1.),nl=dot(Nm,uL),v=0.,kr=min(length(fwidth(vN))*.55,.5);vec3 Q=vP+vN*.62;for(int j=0;j<NK;j++)v+=tap(j,Q);v/=float(NK);v*=smoothstep(-.12,.10,dot(vN,uL));
 vec3 R=reflect(-V,Nm);float ao=clamp(vAm.w,0.,1.),fr=pow(1.-nv,5.);vec3 amb=max(vAm.rgb,0.);
 // engraved number, 01 to 16, near the root of the white side
 float num=0.,nhi=0.;float sg=(vId&3)<2?-1.:1.;if(near>0.&&e<0.){float lc=uShell+(uJoint>.5?8.5:7.),sz=1.55;vec2 p=vec2(l-lc,a*sg)/sz,ld=vec2(dot(uL,normalize(vT)),dot(uL,A)*sg);ld/=max(length(ld),.2);int q=vId>>2;if(q==1||q==2){p=-p;ld=-ld;}if(abs(p.x)<1.&&abs(p.y)<.5){int k=(vId+14)%16;vec2 c0=vec2(float(k%4),float(k/4)),uv=(c0+vec2(.5+p.x*.5,.5-p.y*.5*1.))/4.;float lo=log2(max(px/sz*128.,1.));num=textureLod(uNum,uv,lo).r;nhi=textureLod(uNum,uv+vec2(ld.x,-ld.y)*.0036,lo).r-num;num*=near;nhi*=near;}}
 // white shell
 vec3 W=vec3(.815,.812,.797),dG,sG;green(vP,Nm,V,.40,.12,dG,sG);
 float wr=max((nl+.12)/1.12,0.);
 vec3 cw=W*(1.-.42*num)*(uKey*wr*mix(v,1.,.03)+amb+dG)+(uKey*lamp(R,.38+kr)*v*.75+room(R,.42)*ao*.55)*(.036+.45*fr)+sG*.05+vec3(nhi*.35)*(.3+v);
 // graphite core and neck
 vec3 dG2,sG2;green(vP,Nm,V,.34,.05,dG2,sG2);vec3 Kd=mix(vec3(.0072,.0084,.0092),vec3(.014,.0155,.0165),nk);float br=1.+(vn(vec2(l*1.1,a*46.)+float(vId)*3.)-.5)*.35*fine;
 vec3 F0=mix(vec3(.052,.055,.058),vec3(.17,.178,.182),nk);
 // satin black: almost nothing where the lamp is not, a soft streak where it is, and the green light running along it
 float st=pow(max(dot(Nm,normalize(uL+V)),0.),7.),s2=pow(max(dot(Nm,normalize(uL+V)),0.),46.)/(1.+kr*6.);
 vec3 ck=Kd*(uKey*max(nl,0.)*v+amb)+uKey*uSp*vec3(.94,1.,.99)*(st*.058+s2*.52)*mix(.16,1.,v)*mix(.55,1.,ao)*br+room(R,.34)*mix(.20,1.,ao)*(F0*.24+(1.-F0)*fr*.30)+dG2*.050+sG2*.20;
 vec3 c=mix(cw,ck,max(gra,nk));
 // the guide, unlit: dark glass
 vec3 cg=vec3(.006,.010,.009)+(uKey*lamp(R,.10+kr)*v+room(R,.10)*ao)*(.04+.7*fr);c=mix(c,cg,gd*(1.-.0*g));
 c*=1.-.93*gv*mix(.80,1.,near);
 float em=0.;
 // a lit blade: the shell is frosted glass around a line of light
 if(g>.001){float on=g*smoothstep(0.,.07,fill-vU+.035);vec3 Vt=normalize(vec3(dot(V,normalize(vT)),dot(V,A),dot(V,N)));float dp=.9*min(1.,h*.4),ap=a+dp*Vt.y/max(Vt.z,.35);
  float x=clamp(abs(ap)/max(h,.4),0.,1.),w=exp(-sq((vU-uPu.x)/uPu.y)),lv=uPu.w,fil=exp(-ap*ap/.05)*(.10+.80*close)+.42*exp(-ap*ap/.7),bod=smoothstep(0.,.92,1.-x*x),rim=smoothstep(.80,.97,abs(a)/h)*(1.-smoothstep(.97,1.,abs(a)/h));
  float gr=1.+(vn(vec2(l,a)*vec2(9.,9.))-.5)*.10*fine,far=mix(1.12,.66,smoothstep(.05,1.,vU));
  vec3 G=glass(fil*(.34*lv+uPu.z*w*.85)*far,(.06+.60*bod*bod)*(.72+.34*lv)*far+.26*w*uPu.z*bod,.42+.72*bod+.45*rim,nv,gr);
  G*=1.-.70*gv*mix(.35,1.,close);G*=1.-.30*num;G*=1.-.45*cov(abs(a)-gh-.02,.05,wa)*gra*close;
  vec3 gs=(uKey*lamp(R,.24+kr)*v*.45+room(R,.30)*ao*.6)*(.035+.6*fr);
  float mk=on*(1.-nk*step(.5,uJoint)*.0);c=mix(c,G+gs+W*.055*(uKey*wr*v+amb),mk);em=mk;
  // light runs up the neck in a thin line before the shell begins
  }
 o=pack(c,em*.9);}`;

const FS_STAT = HEAD + SKYF + SKYV + LIGHTS + GLASS + `
in vec3 vP;centroid in vec3 vN;in float vE;flat in int vPt;out vec4 o;uniform vec4 uLens,uCs;uniform vec3 uCore;uniform float uGround,uJoint;vec2 cq(vec2 p){return abs(vec2(uCs.x*p.x+uCs.y*p.y,uCs.x*p.y-uCs.y*p.x));} // lens: level, beat, collar, fill
void main(){vec3 N=normalize(vN),V=normalize(uEye-vP);if(dot(N,V)<0.&&vPt==3)N=-N;vec4 vAm=sky(vP,N);vec3 dx=dFdx(vP),dy=dFdy(vP);float px=max(length(dx),length(dy)),near=clamp(1.6-px*4.5,0.,1.),fine=clamp(1.5-px*11.,0.,1.);
 vec3 p=vP;if(vPt<3)p-=uCore;vec3 Nm=N;if(fine>0.&&vPt!=1)Nm=normalize(N+vec3(vn(p.xy*17.)-.5,vn(p.yx*17.+9.)-.5,0.)*.05*fine);
 float nv=clamp(dot(Nm,V),.06,1.),nl=dot(Nm,uL),v=0.,kr=min(length(fwidth(vN))*.55,.5);vec3 Q=vP+vN*.45;for(int j=0;j<NK;j++)v+=tap(j,Q);v/=float(NK);v*=smoothstep(-.10,.10,dot(vN,uL));
 vec3 R=reflect(-V,Nm),dG,sG;float ao=clamp(vAm.w,0.,1.),fr=pow(1.-nv,5.);green(vP,Nm,V,.32,.05,dG,sG);
 vec3 F0=vPt==2?vec3(.058,.061,.064):vec3(.14,.147,.15),Kd=vPt==2?vec3(.0125,.014,.0152):vec3(.02,.022,.023);float ro=vPt==2?.16:.34;
 // the cap is polished a little finer than the blades: dark faces, and a bright line wherever an edge rolls through the lamp
 float hh=max(dot(Nm,normalize(uL+V)),0.);vec3 c=Kd*(uKey*max(nl,0.)*v+vAm.rgb+dG*.4)+uKey*uSp*vec3(.95,1.,.99)*(vPt==2?pow(hh,90.)*1.15/(1.+kr*5.)+pow(hh,12.)*.050:pow(hh,20.)*.16+pow(hh,6.)*.03)*mix(.12,1.,v)+room(R,ro)*mix(.25,1.,ao)*(F0*.42+(1.-F0)*fr*.35)+sG*F0*1.1;float em=0.;
 float lv=uLens.x;
 if(vPt==1){ // frosted glass over the light
  vec2 q=cq(p.xy);float r=(uCs.z>.5?length(q)/1.06:pow(pow(q.x,4.)+pow(q.y,4.),.25))/5.5,b=uLens.y,hot=exp(-dot(p.xy,p.xy)/8.),ed=smoothstep(.30,1.0,r);float gr=1.+(vn(p.xy*11.)-.5)*.08*fine;
  vec3 off=vec3(.010,.022,.017)+vAm.rgb*.035+(uKey*lamp(R,.20)*v*.6+room(R,.24)*ao)*(.045+.6*fr);
  float f=smoothstep(0.,.35,uLens.w*1.35-r);vec3 G=glass(hot*(.12+.62*b),(.66+.24*b)*(1.-.80*ed),.62+.45*hot,nv,gr);if(uCs.w>.5){float a=exp(-sq((r-.80)/.10)),h=exp(-sq((r-.80)/.035));G=glass(h*(.25+.5*b),a*(.75+.25*b),a*.8+.10,nv,gr);f*=smoothstep(.40,.66,r);}
  c=mix(off,G+(uKey*lamp(R,.18)*v*.55+room(R,.26)*ao*.6)*(.040+.6*fr),clamp(lv,0.,1.)*f);em=clamp(lv,0.,1.)*f;}
 else if(vPt==2){vec2 q=cq(p.xy);float rr=uCs.z>.5?length(q)/1.06:max(q.x,q.y);c+=uGc*lv*(.006+.016*uLens.y)*smoothstep(6.3,5.6,rr)*step(6.,p.z);c*=mix(1.,.25,smoothstep(7.1,6.5,p.z)*step(rr,5.45));
  c+=uGc*uLens.z*.5*smoothstep(3.0,2.3,p.z)*step(5.,rr);}  // light under the cap
 else{float under=smoothstep(-2.5,2.,p.z)*step(vPt==3?0.:2.,3.);c*=vPt==3?.9:1.;c+=uGc*uLens.z*(vPt==3?.045*smoothstep(1.2,2.,p.z):.05*exp(-abs(p.z-uGround-.6)*1.2));}
 o=pack(c,em*.9);}`;

const FS_GROUND = HEAD + LIGHTS + GLASS + STONE + `
in vec3 vP;out vec4 o;uniform sampler2D uGm,uGa;uniform vec4 uRect,uPool,uBeam;uniform vec3 uStone,uFoot;uniform float uGround,uRake,uRel,uLod,uInK,uCg; // beam: head, tail, level, head glow
void main(){vec2 g=vP.xy,uv=(g-uRect.xy)/uRect.zw*.5+.5;float px=length(dFdx(g));
 vec2 Lxy=normalize(uL.xy+1e-5);vec2 dp=g-uPool.xy;float pool=exp(-dot(dp,dp)/(2.*uPool.z*uPool.z)),d0=length(g);
 vec2 sl;float hh,tone,fl,ms;stone(g,Lxy,uRake*.85,uLod,sl,hh,tone,fl,ms);if(uLod>0.){float s=exp(-uLod*.42);sl*=s;ms=mix(1.,ms,s);fl*=s;}
 float calm=mix(1.,.62,exp(-d0*d0/9000.));                                               // quieter under the flower
 float rel=uRel*mix(.30,1.12,pool)*calm;tone=mix(1.,tone,calm);
 // the channel in the stone that carries the beam, and its lip
 float ax=abs(g.x),cw=.17,on=step(g.y,0.)*smoothstep(170.,20.,-g.y),wx=max(px,.02),ch=cov(ax,cw,wx)*on,lip=.7*exp(-sq((ax-cw-.12)/.12))*sign(g.x)*on*clamp(1.4-px*2.6,0.,1.);
 vec3 N=normalize(vec3(-sl*rel+vec2(-lip*.55,0.),1.)),V=normalize(uEye-vP);vec3 Lg=normalize(vec3(Lxy,uRake));float low=min(1.,.30+.78*uL.z);
 vec4 gm=texture(uGm,uv+(-Lxy*hh*1.3)/(2.*uRect.zw));if(uLod>0.){gm=vec4(0);for(int i=0;i<16;i++){float r=sqrt((float(i)+.5)/16.)*uLod*.55,t=float(i)*2.39996;gm+=texture(uGm,uv+vec2(cos(t),sin(t))*r/(2.*uRect.zw));}gm/=16.;}vec3 am=texture(uGa,uv).rgb;
 float nl=clamp(max(dot(N,Lg),0.)/Lg.z,0.,2.1)*mix(1.,ms,(.30+.60*pool)*calm);
 vec3 al=uStone*tone;
 vec3 E=uKey*nl*low*gm.r*mix(uPool.w,1.,pool)+am;
 // green light: near the stone it rakes, so the relief is steeper for it
 vec3 Ng=normalize(vec3(-sl*1.25+vec2(-lip*.8,0.),1.));vec3 dG,sG;vec3 Pg=vP+vec3(0,0,hh*.5);
 float e=0.;for(int i=0;i<NG;i++){if(i>=uGn)break;vec3 d=uG[i].xyz-Pg;float r2=dot(d,d);e+=uG[i].w*max(dot(Ng,d),0.)*inversesqrt(r2)/(r2+60.);}
 E+=uGc*e*1.15;{vec3 d=vec3(0.,0.,1.)-Pg;float r2=dot(d,d);E+=uGc*uCg*max(dot(Ng,d),0.)*inversesqrt(r2)/(r2+240.);}
 if(uIn.w>.001){vec3 d=uIn.xyz-Pg;float r2=dot(d,d);E+=uGc*uIn.w*uInK*max(dot(Ng,d),0.)*inversesqrt(r2)/(r2+300.)*mix(.10,1.,smoothstep(.02,1.,gm.b))*gm.b;}
 // the beam: a lit length of the channel, y from tail to head
 float bl=0.,hd=0.,em=0.;if(uBeam.z>.001){float y0=uBeam.y,y1=min(uBeam.x,-5.5);if(y1>y0){float D=ax+.35;vec2 q=vec2(y1-g.y,y0-g.y),k=q/sqrt(q*q+D*D);float side=-sign(g.x),f=(k.x-k.y);
   bl=f*(max(Ng.x*side,0.)*1.7/(D+1.2)+.95/(D*D*.30+1.6))*uBeam.z;                                          // the lit length, seen from the stone beside it
   float yy=g.y-y1,hl=exp(-(yy<0.?yy*yy/520.:yy*yy/9.));vec2 dh=vec2(-g.x,-yy*.35);float r2=dot(dh,dh);hd=uBeam.w*hl*(.55+1.4*max(dot(Ng,normalize(vec3(dh,1.4))),0.))/(r2*.55+2.6);
   em=ch*smoothstep(y1+.8,y1-1.6,g.y)*(uBeam.z*.62+2.2*uBeam.w*hl);}}
 E+=uGc*(bl*.62+hd*2.6);
 // the foot of the stem sits in a shallow seat
 float ft=smoothstep(8.4,5.8,d0);E*=1.-.35*ft;
 vec3 c=al*E*(1.-.40*ch);
 c+=vec3(.9,1.,.98)*fl*pool*(uDark>.5?.030:.018)*nl*gm.r*uKey;                             // mica
 vec3 H=normalize(Lg+V);c+=uKey*low*gm.r*pow(max(dot(N,H),0.),14.)*(uDark>.5?.0085:.012)*mix(.4,1.,pool);
 float hot=clamp(em,0.,3.);c+=glass(hot*.85,hot*.55,0.,1.,1.);
 o=pack(c,clamp(em,0.,1.));}`;

const FS_DOWN = `#version 300 es
precision highp float;in vec2 vQ;out vec4 o;uniform sampler2D uT;uniform vec2 uUv,uPx;uniform float uFirst;
vec3 s(vec2 p){vec4 t=textureLod(uT,min(p,uUv-uPx*.5),0.);if(uFirst<.5)return t.rgb;float m=max(t.r,max(t.g,t.b));return min(t.rgb/max(1.-m,.02),vec3(8.))*t.a;}
void main(){vec2 p=(vQ*.5+.5)*uUv;vec3 c=s(p)*.25;c+=(s(p+uPx*vec2(1,1))+s(p+uPx*vec2(-1,1))+s(p+uPx*vec2(1,-1))+s(p+uPx*vec2(-1,-1)))*.125;c+=(s(p+uPx*vec2(2,0))+s(p-uPx*vec2(2,0))+s(p+uPx*vec2(0,2))+s(p-uPx*vec2(0,2)))*.0625;o=vec4(c,1.);}`;
const FS_UP = `#version 300 es
precision highp float;in vec2 vQ;out vec4 o;uniform sampler2D uT;uniform vec2 uUv,uPx;uniform float uK;vec3 s(vec2 p){return textureLod(uT,min(p,uUv-uPx*.5),0.).rgb;}
void main(){vec2 p=(vQ*.5+.5)*uUv;vec3 c=s(p)*4.;c+=(s(p+uPx*vec2(1,0))+s(p-uPx*vec2(1,0))+s(p+uPx*vec2(0,1))+s(p-uPx*vec2(0,1)))*2.;c+=s(p+uPx)+s(p-uPx)+s(p+uPx*vec2(1,-1))+s(p-uPx*vec2(1,-1));o=vec4(c/16.*uK,1.);}`;
const FS_OUT = `#version 300 es
precision highp float;precision highp int;in vec2 vQ;out vec4 o;uniform sampler2D uT,uB;uniform vec2 uUv,uBuv;uniform float uBl,uEx,uGrain;
void main(){vec2 q=vQ*.5+.5;vec4 t=textureLod(uT,q*uUv,0.);float m=max(t.r,max(t.g,t.b));vec3 c=t.rgb/max(1.-m,.02);c+=textureLod(uB,q*uBuv,0.).rgb*uBl;c*=uEx;
 m=max(c.r,max(c.g,c.b));float k=.78,s=m<k?m:1.-(1.-k)*exp(-(m-k)/(1.-k));c*=s/max(m,1e-5);c=mix(c,vec3(s),.42*smoothstep(1.25,5.,m));
 c=mix(12.92*c,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c));
 uvec2 h=uvec2(gl_FragCoord.xy);h=h*1664525u+1013904223u;h.x+=h.y*1664525u;h.y+=h.x*1664525u;h^=h>>16u;h.x+=h.y*1664525u;h.y+=h.x*1664525u;h^=h>>16u;
 float n=float(h.x>>16u)/65535.+float(h.y>>16u)/65535.-1.;c+=n*uGrain*(.35+.65*(1.-abs(2.*s-1.)))+n*(1./255.);o=vec4(c,1.);}`;

// ---- small matrix helpers
const nrm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); }, dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mul = (a, b) => { const r = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; r[i * 4 + j] = s; } return r; };
const viewM = (e, z, x, y) => new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot3(x, e), -dot3(y, e), -dot3(z, e), 1]);
const frame = d => { const u = Math.abs(d[2]) > .98 ? [0, 1, 0] : [0, 0, 1], x = nrm(crs(u, d)); return [x, crs(d, x)]; };

const LOOK = {
  pale: { stone: [.582, .585, .570], key: [1.20, 1.172, 1.122], sky: [.240, .257, .272], floor: [.17, .175, .172], roomA: [.52, .55, .56], roomB: [.96, .99, 1.0], bloom: .55, poolMin: .42, rel: 1 },
  dark: { stone: [.0270, .0300, .0320], key: [1.14, 1.122, 1.085], sky: [.185, .198, .210], floor: [.018, .020, .021], roomA: [.17, .19, .20], roomB: [.72, .76, .78], bloom: .80, poolMin: .34, rel: 1.25 },
};

class Renderer {
  constructor(cv, form, opt = {}) {
    const gl = this.gl = cv.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }); if (!gl) throw new Error('no webgl2');
    this.cv = cv; this.F = FORMS[form]; this.opt = opt; const low = opt.low; this.NK = opt.nk || (low ? 10 : 20); this.NS = opt.ns || (low ? 10 : 14); this.NG = 24;
    this.hf = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')); gl.getExtension('OES_texture_float_linear');
    this.par = gl.getExtension('KHR_parallel_shader_compile'); this.aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    this.progs = {}; this.todo = this.build().map(([n, v, f]) => (this.prog(n, v, f), n)); this.log = opt.log; this.meshes(); this.targets();
  }
  src(s) { return s.replace(/\bNL\b/g, this.NK + this.NS).replace(/\bNK\b/g, this.NK).replace(/\bNS\b/g, this.NS).replace(/\bNG\b/g, this.NG); }
  prog(name, v, f) { const gl = this.gl, p = gl.createProgram(), sh = [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].map(([t, s]) => { const h = gl.createShader(t); gl.shaderSource(h, this.src(s)); gl.compileShader(h); gl.attachShader(p, h); return h; });
    if (v === VS_FULL) gl.bindAttribLocation(p, 0, 'aP'); gl.linkProgram(p); this.progs[name] = { p, sh, name, c: {} }; }
  build() { // the order matters: what the first picture needs least comes last
    return [['slateH', VS_FULL, SLATE_H], ['slateN', VS_FULL, SLATE_N], ['slateD', VS_FULL, SLATE_D], ['shb', VS_SHB, FS_NONE], ['shs', VS_SHS, FS_NONE], ['gmap', VS_FULL, FS_GMAP], ['gao', VS_FULL, FS_GAO], ['bake', VS_BAKE, FS_BAKE],
      ['ground', VS_GROUND, FS_GROUND], ['stat', VS_STAT, FS_STAT], ['blade', VS_BLADE, FS_BLADE], ['ck', VS_CK, FS_NONE], ['down', VS_FULL, FS_DOWN], ['up', VS_FULL, FS_UP], ['out', VS_FULL, FS_OUT]]; }
  // call once a frame until it answers true. All programs are compiled side by side from the start, then the stone is made in a few steps
  ready() { const gl = this.gl; if (this.ok) return true; if (gl.isContextLost()) throw new Error('context lost');
    while (this.todo.length) { const q = this.progs[this.todo[0]]; if (this.par && !gl.getProgramParameter(q.p, this.par.COMPLETION_STATUS_KHR)) return false; if (!gl.getProgramParameter(q.p, gl.LINK_STATUS)) throw new Error(q.name + ': ' + (q.sh.map(h => gl.getShaderInfoLog(h)).join('\n') || gl.getProgramInfoLog(q.p))); q.sh.forEach(h => gl.deleteShader(h)); this.todo.shift(); if (!this.par) return false; }
    if (!this.slate(this.opt.tiles || 24)) return false; this.ok = true; return true; }
  use(n) { const q = this.progs[n], gl = this.gl; gl.useProgram(q.p); this.cur = q; return q; }
  u(n) { const q = this.cur; return n in q.c ? q.c[n] : q.c[n] = this.gl.getUniformLocation(q.p, n); }
  f1(n, v) { this.gl.uniform1f(this.u(n), v); } i1(n, v) { this.gl.uniform1i(this.u(n), v); } f2(n, a, b) { this.gl.uniform2f(this.u(n), a, b); } v3(n, v) { this.gl.uniform3fv(this.u(n), v); } v4(n, v) { this.gl.uniform4fv(this.u(n), v); }
  tex(w, h, fmt, mips = 1, filt, wrap) { const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, mips, fmt, w, h); const f = filt || gl.LINEAR, W = wrap || gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips > 1 ? gl.LINEAR_MIPMAP_LINEAR : f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, W); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, W); return t; }
  fbo(t, depth) { const gl = this.gl, f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, depth ? gl.DEPTH_ATTACHMENT : gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return f; }
  bind(unit, t, name) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); if (name) this.i1(name, unit); }
  mesh(v, i, stride, sizes) { const gl = this.gl, o = gl.createVertexArray(); gl.bindVertexArray(o); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW); let q = 0; sizes.forEach((n, k) => { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, n, gl.FLOAT, false, stride * 4, q * 4); q += n; });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, i, gl.STATIC_DRAW); gl.bindVertexArray(null); return { o, n: i.length }; }
  meshes() {
    const F = this.F, low = this.opt.low, B = [0, 1].map(k => bladeShape(F, k)); this.shape = B; this.hi = [[116, 11], [74, 7], [44, 4]].slice(low ? 1 : 0).map(([a, b]) => B.map(s => { const m = bladeMesh(s, a, b); return this.mesh(m.v, m.i, 14, [4, 4, 4, 2]); }));
    this.along = B.map(S => Array.from({ length: 12 }, (_, i) => { const u = i / 11, m = S.m(u * S.len); return { u, r: Math.max(9, S.h(u * S.len) + 4), S: { rp: S.rp, len: S.len, outer: S.outer, m: () => m } }; }));
    this.lo = B.map(s => { const m = bladeMesh(s, 30, 2); return this.mesh(m.v, m.i, 14, [4, 4, 4, 2]); });
    [this.stat, this.statLo] = [0, 1].map(lo => { const s = coreMesh(lo, F), h = hubMesh(F, lo), b = s.v.length / 8; return this.mesh(new Float32Array([...s.v, ...h.v]), new Uint16Array([...s.i, ...h.i.map(x => x + b)]), 8, [4, 4]); });
    this.tri = this.mesh(new Float32Array([-1, -1, 3, -1, -1, 3]), new Uint16Array([0, 1, 2]), 2, [2]); this.quad = this.mesh(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), new Uint16Array([0, 1, 2, 2, 1, 3]), 2, [2]);
  }
  targets() {
    const gl = this.gl, NK = this.NK, NS = this.NS, low = this.opt.low; const a = low ? 384 : 512, b = low ? 192 : 256, cols = 5, rows = Math.ceil(NK / cols), W = cols * a + 2 * b, H = Math.max(rows * a, Math.ceil(NS / 2) * b); this.sm = { W, H };
    this.tiles = []; for (let j = 0; j < NK; j++) this.tiles.push([(j % cols) * a, Math.floor(j / cols) * a, a]); for (let j = 0; j < NS; j++) this.tiles.push([cols * a + (j % 2) * b, Math.floor(j / 2) * b, b]);
    const t = this.shT = this.tex(W, H, gl.DEPTH_COMPONENT16); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); this.shF = this.fbo(t, 1);
    this.uTi = new Float32Array((NK + NS) * 4); this.tiles.forEach(([x, y, s], j) => this.uTi.set([x / W, y / H, s / W, s / H], j * 4));
    this.skT = this.tex(16, 16, gl.RGBA32F, 1, gl.NEAREST); const hf = this.hf ? gl.RGBA16F : gl.RGBA8; this.fmt = hf;
    // ground maps: full size, smaller for a small picture, smallest for stone that is out of focus
    this.gm = [[low ? [420, 280] : [570, 380], [168, 112]], [[270, 180], [120, 80]], [[150, 100], [84, 56]]].map(([s, a]) => { const t = this.tex(...s, hf), u = this.tex(...a, hf); return { s, t, f: this.fbo(t), as: a, at: u, af: this.fbo(u) }; });
    this.amT = this.tex(256, 128, hf); this.amF = this.fbo(this.amT); this.ckS = [768, 512]; this.ckT = this.tex(...this.ckS, gl.RGBA8); this.ckF = this.fbo(this.ckT);
    // sky directions: three rings over the stone, weighted by the solid angle each stands for
    const D = this.skD = new Float32Array(NS * 4), n1 = NS > 12 ? 3 : 2, n2 = NS > 12 ? 5 : 4, n3 = NS - n1 - n2; let j = 0; for (const [n, el, sa, o] of [[n1, 72, .152, .3], [n2, 45, .348, .1], [n3, 19, .5, .55]]) for (let i = 0; i < n; i++, j++) { const e = el * PI / 180, f = (i / n) * TAU + o; D.set([Math.cos(f) * Math.cos(e), Math.sin(f) * Math.cos(e), Math.sin(e), 2 * sa / n], j * 4); }
    let s = 0; for (let k = 0; k < NS; k++) s += D[k * 4 + 2] * D[k * 4 + 3]; for (let k = 0; k < NS; k++) D[k * 4 + 3] /= s;
    this.numbers();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  // engraved numbers 01 to 16, drawn once (and again when the brand's typeface has arrived)
  numbers() { const gl = this.gl, c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 512, 512); x.fillStyle = '#fff'; x.font = '500 60px "Red Hat Mono", "Red Hat Text", ui-monospace, monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; try { x.letterSpacing = '5px'; } catch (e) {}
    for (let k = 0; k < 16; k++) x.fillText(String(k + 1).padStart(2, '0'), (k % 4) * 128 + 66, Math.floor(k / 4) * 128 + 66); this.numT = this.numT || gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.numT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
  full(name, fb, w, h, set) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, w, h); this.use(name); set && set(); gl.bindVertexArray(this.tri.o); gl.drawElements(gl.TRIANGLES, 3, gl.UNSIGNED_SHORT, 0); }
  slate(budget) { const gl = this.gl, N = this.opt.slate || (this.opt.low ? 1024 : 2048), D = this.opt.low ? 512 : 1024; this.span = 620; let S = this.sg; gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    if (!S) { S = this.sg = { t0: this.tex(N, N, gl.RGBA8, 1, gl.NEAREST), i: 0, q: [] }; this.slT = this.tex(N, N, gl.RGBA8, Math.log2(N) + 1, null, gl.MIRRORED_REPEAT); this.sdT = this.tex(D, D, gl.RGBA8, Math.log2(D) + 1, null, gl.REPEAT); S.f = [this.fbo(S.t0), this.fbo(this.slT), this.fbo(this.sdT)]; const T = 256;
      for (const [p, n, size] of [['slateH', 0, N], ['slateN', 1, N], ['slateD', 2, D]]) { for (let y = 0; y < size; y += T) for (let x = 0; x < size; x += T) S.q.push([p, n, size, x, y, T]); S.q.push([null, n]); } }
    gl.enable(gl.SCISSOR_TEST);
    for (let k = 0; k < budget && S.i < S.q.length; k++) { const [p, n, size, x, y, T] = S.q[S.i++]; if (!p) { if (n) { const t = n === 1 ? this.slT : this.sdT; gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); if (n === 2 && this.aniso) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4); } break; }
      gl.scissor(x, y, T, T); this.full(p, S.f[n], size, size, () => { if (n === 0) { this.f1('uSpan', this.span); this.f1('uSeed', this.opt.seed ?? 311); } if (n === 1) { this.bind(0, S.t0, 'uT'); this.f1('uTexel', this.span / N); } }); }
    gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, null); if (S.i < S.q.length) return false; gl.deleteTexture(S.t0); S.f.forEach(f => gl.deleteFramebuffer(f)); this.sg = null; return true; }
  size(w, h) { // offscreen targets for views up to w x h
    const gl = this.gl; w = Math.max(16, w); h = Math.max(16, h); if (this.tw === w && this.th === h) return; this.tw = w; this.th = h; for (const x of this.old || []) x(); this.old = []; const S = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    const rb = f => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, S, f, w, h); this.old.push(() => gl.deleteRenderbuffer(r)); return r; };
    const F = this.msF = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, F); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb(this.fmt)); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb(gl.DEPTH_COMPONENT24));
    const T = (a, b) => { const t = this.tex(a, b, this.fmt), f = this.fbo(t); this.old.push(() => { gl.deleteTexture(t); gl.deleteFramebuffer(f); }); return { t, f, w: a, h: b }; };
    this.old.push(() => gl.deleteFramebuffer(F)); this.hdr = T(w, h); this.bl = []; let a = w, b = h; for (let i = 0; i < 6 && Math.min(a, b) > 6; i++) { a = Math.ceil(a / 2); b = Math.ceil(b / 2); this.bl.push(T(a, b)); } gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
  common(s) { const F = this.F; this.bind(0, this.skT, 'uSk'); this.v4('uBp', s.bp); this.v4('uBq', s.bq); this.gl.uniform4f(this.u('uF'), F.Cup / F.wid, F.Lift, F.Twist, F.joint); }
  type(k) { const S = this.shape[k]; this.gl.uniform3f(this.u('uTy'), S.len, S.rp, this.F.joint ? this.F.piv[k][1] : 0); this.ids(k ? [0, 3, 4, 7, 8, 11, 12, 15] : [1, 2, 5, 6, 9, 10, 13, 14]); }
  ids(a) { const v = this.idv || (this.idv = new Int32Array(8)); v.set(a); this.gl.uniform1iv(this.u('uId'), v); }
  blades(set) { const gl = this.gl; for (const k of [0, 1]) { this.type(k); gl.bindVertexArray(set[k].o); gl.drawElementsInstanced(gl.TRIANGLES, set[k].n, gl.UNSIGNED_SHORT, 0, 8); } }
  // shadow maps for this pose
  light(s) {
    const gl = this.gl, NK = this.NK, NS = this.NS, N = NK + NS, L = nrm(s.light), [X, Y] = frame(L), c = s.bound, r = c[3], q = .5 / r; this.L = L; this.LX = X; this.LY = Y;
    const mx = this.mx || (this.mx = [0, 1, 2].map(() => new Float32Array(N * 4)));
    for (let j = 0; j < N; j++) { let d; if (j < NK) { const f = Math.sqrt((j + .5) / NK) * (s.soft || .125), t = j * 2.399963; d = nrm(L.map((v, i) => v + X[i] * Math.cos(t) * f + Y[i] * Math.sin(t) * f)); } else d = [...this.skD.subarray((j - NK) * 4, (j - NK) * 4 + 3)];
      const [x, y] = frame(d); mx[0].set([x[0] * q, x[1] * q, x[2] * q, .5 - dot3(x, c) * q], j * 4); mx[1].set([y[0] * q, y[1] * q, y[2] * q, .5 - dot3(y, c) * q], j * 4); mx[2].set([-d[0] * q, -d[1] * q, -d[2] * q, .5 + dot3(d, c) * q], j * 4); }
    gl.bindTexture(gl.TEXTURE_2D, this.skT); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 16, 16, gl.RGBA, gl.FLOAT, s.sk);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shF); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.viewport(0, 0, this.sm.W, this.sm.H); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.2, 1);
    const rows = j => ['uX', 'uY', 'uZ'].forEach((n, k) => gl.uniform4fv(this.u(n), mx[k].subarray(j * 4, j * 4 + 4)));
    this.use('shb'); this.common(s); for (const k of [0, 1]) { this.type(k); gl.bindVertexArray(this.lo[k].o); for (let j = 0; j < N; j++) { const t = this.tiles[j]; gl.viewport(t[0], t[1], t[2], t[2]); rows(j); gl.drawElementsInstanced(gl.TRIANGLES, this.lo[k].n, gl.UNSIGNED_SHORT, 0, 8); } }
    this.use('shs'); this.v3('uCore', s.core); gl.bindVertexArray(this.statLo.o); for (let j = 0; j < N; j++) { const t = this.tiles[j]; gl.viewport(t[0], t[1], t[2], t[2]); rows(j); gl.drawElements(gl.TRIANGLES, this.statLo.n, gl.UNSIGNED_SHORT, 0); }
    gl.disable(gl.POLYGON_OFFSET_FILL);
  }
  maps() { const gl = this.gl; this.bind(1, this.shT, 'uSh'); gl.uniform4fv(this.u('uMX'), this.mx[0]); gl.uniform4fv(this.u('uMY'), this.mx[1]); gl.uniform4fv(this.u('uMZ'), this.mx[2]); gl.uniform4fv(this.u('uTi'), this.uTi); this.f1('uBias', .22 / (2 * this.bound[3])); }
  // draw one view of a lit pose into the canvas
  view(s, w) {
    const gl = this.gl, F = this.F, K = LOOK[w.dark ? 'dark' : 'pale'], day = s.day, NS = this.NS; const asp = w.asp || w.w / w.h;
    // camera: straight down on the stone, leaning a little with the pointer; close-ups pass their own
    let D = 620, tgt = w.at || [0, 0, 0], e; const half = (w.half || 150) * (s.zoom || 1); { const sx = Math.sin(s.tilt[0] + (w.lean ? w.lean[0] : 0)), sy = Math.sin(s.tilt[1] + (w.lean ? w.lean[1] : 0)); e = nrm([sx, sy, 1]).map((x, i) => x * D + tgt[i]); }
    const z = nrm(e.map((x, i) => x - tgt[i])), up = w.roll ? [Math.sin(w.roll), Math.cos(w.roll), 0] : [0, 1, 0], x = nrm(crs(up, z)), y = crs(z, x), f = D / half, n = D * .35, fr = D * 2.2;
    const S = w.sub || [0, 0, 1, 1], px = (asp < 1 ? f : f / asp) / S[2], py = (asp < 1 ? f * asp : f) / S[3], cx = ((w.cx || 0) + S[0]) / S[2], cy = ((w.cy || 0) + S[1]) / S[3], pr = new Float32Array([px, 0, 0, 0, 0, py, 0, 0, cx, cy, -(fr + n) / (fr - n), -1, 0, 0, -2 * fr * n / (fr - n), 0]), VP = mul(pr, viewM(e, z, x, y));
    // the piece of stone this view can see
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const d = z.map((v, i) => -v + x[i] * (a + cx) / px + y[i] * (b + cy) / py), t = (F.Ground - e[2]) / d[2], gx = e[0] + d[0] * t, gy = e[1] + d[1] * t; x0 = Math.min(x0, gx); x1 = Math.max(x1, gx); y0 = Math.min(y0, gy); y1 = Math.max(y1, gy); }
    const rect = [(x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2 + 4, (y1 - y0) / 2 + 4], L = this.L; this.bound = s.bound;
    const night = w.dark ? mix(1.7, 1, sstep(.15, .7, day.key)) : 1, key = K.key.map(v => v * day.key * night), sky = K.sky.map(v => v * day.sky), sc = this.sc || (this.sc = new Float32Array(NS * 4)); for (let j = 0; j < NS; j++) { const d = this.skD, h = Math.hypot(L[0], L[1]) || 1, k = 1 + .62 * (d[j * 4] * L[0] + d[j * 4 + 1] * L[1]) / h; sc.set([sky[0] * k * mix(1, 1.03, d[j * 4 + 2]), sky[1] * k, sky[2] * k * mix(1.03, 1, k - .8), 0], j * 4); }
    const inn = s.inner || [0, 0, 20, 0]; gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    if (inn[3] > .001) { gl.bindFramebuffer(gl.FRAMEBUFFER, this.ckF); gl.viewport(0, 0, ...this.ckS); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT); this.use('ck'); this.common(s); this.v4('uRect', rect); this.f1('uGround', F.Ground);
      for (let k = 0; k < 4; k++) { const a = k * PI / 2 + .6, o = 1.5; gl.colorMask(k === 0, k === 1, k === 2, k === 3); this.gl.uniform3f(this.u('uFrom'), inn[0] + Math.cos(a) * o, inn[1] + Math.sin(a) * o, inn[2] + (k - 1.5) * 2.2); this.blades(this.lo); } gl.colorMask(true, true, true, true); }
    const M = this.gm[w.lod > 0 ? 2 : w.w < 640 ? 1 : 0]; this.full('gmap', M.f, ...M.s, () => { this.maps(); this.v4('uRect', rect); this.f1('uGround', F.Ground); this.bind(2, this.ckT, 'uCk'); this.v4('uIn', inn); });
    this.full('gao', M.af, ...M.as, () => { this.maps(); this.v4('uRect', rect); this.f1('uGround', F.Ground); this.v4('uSkD', this.skD); this.v4('uSkC', sc); });
    const amb = () => { this.v4('uSkD', this.skD); this.v4('uSkC', sc); this.v3('uFloor', K.floor.map(v => v * day.sky)); }; this.mark('ground maps');
    if (this.baked !== K) { this.baked = K; gl.bindFramebuffer(gl.FRAMEBUFFER, this.amF); gl.viewport(0, 0, 256, 128); this.use('bake'); this.common(s); this.maps(); amb(); this.blades(this.lo); this.mark('light map'); }
    // the scene
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.msF); gl.viewport(0, 0, w.w, w.h); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, w.w, w.h); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const gc = [.085, 1.0, .40], dim = mix(.30, 1, day.sky), lights = () => { this.v3('uEye', e); this.v3('uL', L); this.v3('uLX', this.LX); this.v3('uLY', this.LY); this.v3('uKey', key); { const q = day.room ?? day.sky; this.v3('uSkyA', K.roomA.map(v => v * q)); this.v3('uSkyB', K.roomB.map(v => v * q)); } this.v3('uFloorR', K.floor.map(v => v * day.sky)); this.v3('uGc', gc); this.v4('uG', s.greens); this.i1('uGn', s.gn); this.v4('uIn', inn); this.f1('uDark', w.dark ? 1 : 0); this.f1('uSp', day.spec || 1); };
    this.use('blade'); this.common(s); this.maps(); lights(); this.bind(6, this.amT, 'uAmb'); gl.uniformMatrix4fv(this.u('uVP'), false, VP); this.bind(3, this.numT, 'uNum'); this.f1('uJoint', F.joint); this.v4('uPu', s.pu);
    // only the blades this view can see, only the sides that face it, only as many triangles as its size can show
    { const ppu = w.h / (2 * half * S[3]), set = this.hi[Math.min(this.hi.length - 1, ppu > 4.6 ? 0 : ppu > 1.7 ? 1 : 2)], tight = half * Math.max(S[2] * Math.max(1, asp), S[3]) < 110; gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
      const see = (k, id) => !tight || this.along[k].some(q => { const p = pointOn(F, q.S, id, s.sk, q.u), c = i => VP[i] * p[0] + VP[4 + i] * p[1] + VP[8 + i] * p[2] + VP[12 + i], W = c(3); return Math.abs(c(0)) < W + q.r * px && Math.abs(c(1)) < W + q.r * py; });
      for (const k of [0, 1]) { this.type(k); this.f1('uShell', this.shape[k].shell); gl.bindVertexArray(set[k].o); for (const side of [0, 1]) { const ids = [0, 1, 2, 3].map(q => q * 4 + (k ? 3 * side : 1 + side)).filter(id => see(k, id)); if (!ids.length) continue; gl.frontFace(side ? gl.CW : gl.CCW); this.ids(ids); gl.drawElementsInstanced(gl.TRIANGLES, set[k].n, gl.UNSIGNED_SHORT, 0, ids.length); } } gl.disable(gl.CULL_FACE); gl.frontFace(gl.CCW); }
    this.mark('blades'); this.use('stat'); this.maps(); lights(); amb(); gl.uniformMatrix4fv(this.u('uVP'), false, VP); this.v3('uCore', s.core); this.v4('uLens', s.lens); { const k = F.core === 'turned' ? Math.SQRT1_2 : 1; gl.uniform4f(this.u('uCs'), k, k < 1 ? k : 0, F.core === 'round' ? 1 : 0, F.core === 'ring' ? 1 : 0); } this.f1('uGround', F.Ground); this.f1('uJoint', F.joint); { const m = w.h / (2 * half * S[3]) > 1.7 ? this.stat : this.statLo; gl.bindVertexArray(m.o); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0); }
    this.mark('core'); this.use('ground'); lights(); gl.uniformMatrix4fv(this.u('uVP'), false, VP); this.f1('uGround', F.Ground); this.v4('uRect', rect); this.bind(1, M.t, 'uGm'); this.bind(2, M.at, 'uGa'); this.bind(4, this.slT, 'uSl'); this.bind(5, this.sdT, 'uSd'); this.f1('uSpan', this.span); this.f1('uFineK', mix(.45, 1, day.sky)); this.v3('uStone', K.stone); this.v4('uBeam', s.beam); this.f1('uLod', w.lod || 0); this.f1('uInK', w.dark ? 2.2 : 1); this.f1('uCg', (w.dark ? 330 : 300) * s.lens[0] * (.55 + .45 * s.lens[1]));
    { const h = Math.hypot(L[0], L[1]) || 1, R = 175; gl.uniform4f(this.u('uPool'), L[0] / h * R * .92, L[1] / h * R * .92, 168, mix(K.poolMin * .55, K.poolMin, day.sky)); this.f1('uRake', clamp(.28 + .42 * L[2] / h, .44, 1.0)); this.f1('uRel', K.rel * mix(1.0, 1, day.sky)); }
    gl.bindVertexArray(this.quad.o); gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
    this.mark('stone');
    // resolve, bloom from the light only, develop
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msF); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.hdr.f); gl.disable(gl.SCISSOR_TEST); gl.blitFramebuffer(0, 0, this.tw, this.th, 0, 0, this.tw, this.th, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.disable(gl.DEPTH_TEST);
    this.mark('resolve'); let src = this.hdr, vw = w.w, vh = w.h; const lv = []; for (const b of this.bl) { const nw = Math.max(1, Math.ceil(vw / 2)), nh = Math.max(1, Math.ceil(vh / 2)), S = src, a = vw, c = vh; this.full('down', b.f, nw, nh, () => { this.bind(0, S.t, 'uT'); this.f2('uUv', a / S.w, c / S.h); this.f2('uPx', 1 / S.w, 1 / S.h); this.f1('uFirst', S === this.hdr ? 1 : 0); }); lv.push([b, nw, nh]); src = b; vw = nw; vh = nh; }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = lv.length - 1; i > 0; i--) { const [a, aw, ah] = lv[i], [b, bw, bh] = lv[i - 1]; this.full('up', b.f, bw, bh, () => { this.bind(0, a.t, 'uT'); this.f2('uUv', aw / a.w, ah / a.h); this.f2('uPx', 1 / a.w, 1 / a.h); this.f1('uK', .82); }); } gl.disable(gl.BLEND); this.mark('bloom');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(w.x, w.y, w.w, w.h); gl.enable(gl.SCISSOR_TEST); gl.scissor(w.x, w.y, w.w, w.h); this.use('out'); this.bind(0, this.hdr.t, 'uT'); this.bind(1, lv[0][0].t, 'uB'); this.f2('uUv', w.w / this.hdr.w, w.h / this.hdr.h); this.f2('uBuv', lv[0][1] / lv[0][0].w, lv[0][2] / lv[0][0].h); this.f1('uBl', K.bloom * .16); this.f1('uEx', s.exp || 1); this.f1('uGrain', .010);
    gl.bindVertexArray(this.tri.o); gl.drawElements(gl.TRIANGLES, 3, gl.UNSIGNED_SHORT, 0); gl.disable(gl.SCISSOR_TEST); this.mark('develop');
  }
  mark(n) { if (this.trace) this.trace(n); }
  draw(s, views) { if (!this.ready() || !views.length) return false; { let w = 0, h = 0; for (const v of views) { w = Math.max(w, v.w); h = Math.max(h, v.h); } this.size(w, h); } this.bound = s.bound; this.baked = null; this.light(s); for (const w of views) this.view(s, w); return true; }
}
// ---------------------------------------------------------------- the pose: from a handful of numbers to everything the renderer needs
const NB = 16, NODES = 16;
const blank = () => ({ sk: new Float32Array(NB * NODES * 4), bp: new Float32Array(64), bq: new Float32Array(64), greens: new Float32Array(96), gn: 0, light: [-.7, .7, 1.1], tilt: [0, 0], core: [0, 0, 0], lens: [1, .5, 1, 1], pu: [-1, .13, 1, .7], beam: [-400, -400, 0, 0], inner: [0, 0, 20, 0], day: { key: 1, sky: 1 }, bound: [0, 0, 0, 150], zoom: 1, exp: 1 });
// how far each blade is turned for a lamp at this angle: 0 shows the white shell, PI shows the graphite. This is round 2's rule, unchanged.
function turnFor(i, light) { const q = i >> 2, k = ((i & 3) - 1.5) / 1.5, al = ANG[q] + Math.sign(k) * 1.35 * (.72 + .28 * Math.abs(k)), lam = .5 + .5 * Math.cos(al - light); let x = clamp((lam - .12) / .74); x = .45 * x + .55 * x * x * (3 - 2 * x); return (1 - x) * PI; }
const CLOSED = { a: 1.22, b: 1.2, w: .5 }; // the bud: upright at the root, curling in until the tips interlock over the core
const cub = (o, u) => { const x = clamp(u) * 3, i = Math.min(2, Math.floor(x)), f = x - i, p = k => k < 0 ? 2 * o[0] - o[1] : k > 3 ? 2 * o[3] - o[2] : o[k], a = p(i - 1), b = p(i), c = p(i + 1), d = p(i + 2); return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); };
// lay one blade's spine: o = four openness values from root to tip
function spine(F, S, o, sk, row, C = CLOSED) {
  let X = 0, Z = 0, t0 = 0; const n = NODES - 1, seg = S.len / n; let ext = 0, zt = 0, zb = 0;
  for (let k = 0; k <= n; k++) { const u = k / n, l = u * S.len, O = cub(o, u), th = mix(C.a + C.b * u, F.Base + F.Curl * clamp((l - S.off) / S.L2, 0, 1.02), O);
    if (k) { const d = th - t0; if (Math.abs(d) > 1e-3) { X += seg / d * (Math.sin(th) - Math.sin(t0)); Z += seg / d * (Math.cos(t0) - Math.cos(th)); } else { X += seg * Math.cos(t0 + d / 2); Z += seg * Math.sin(t0 + d / 2); } }
    sk.set([X, Z, th, mix(C.w, 1, clamp(O, 0, 1.15))], (row * NODES + k) * 4); t0 = th; ext = Math.max(ext, S.rp + X); zt = Math.max(zt, Z); zb = Math.min(zb, Z); }
  return [ext, zt, zb];
}
function pointOn(F, S, id, sk, u) { const x = Math.min(u * (NODES - 1), NODES - 1.001), i = Math.floor(x), f = x - i, a = (id * NODES + i) * 4, g = k => mix(sk[a + k], sk[a + 4 + k], f), X = g(0), Z = g(1), th = g(2), ws = g(3), y0 = F.joint ? F.piv[S.outer][1] : 0, m = y0 + (S.m(u * S.len) - y0) * ws, z0 = F.Cup / F.wid * m * m - (S.outer ? F.Lift * (sstep(0, .35, u) + .62 * sstep(.42, .92, u)) : 0);
  const r = S.rp + X - Math.sin(th) * z0, y = ((id & 3) < 2 ? -1 : 1) * m, z = Z + Math.cos(th) * z0, c = Math.cos(ANG[id >> 2]), s = Math.sin(ANG[id >> 2]); return [r * c - y * s, r * s + y * c, z]; }
// fill in everything that follows from the blades: bounds, and the chain of green lights along each lit one
function finish(F, B, s, ext) {
  const [e, zt, zb] = ext, cz = (zt + zb) / 2, R = Math.hypot(e + 8, (zt - zb) / 2 + 9); s.bound = [0, 0, cz, R]; const lit = []; for (let i = 0; i < NB; i++) if (s.bq[i * 4] > .01) lit.push(i);
  s.gn = 0; if (!lit.length) return s; const per = lit.length === 1 ? 7 : Math.max(1, Math.floor(24 / lit.length)); let n = 0;
  for (const id of lit) { const S = B[(id & 3) === 0 || (id & 3) === 3 ? 1 : 0], g = s.bq[id * 4], fill = s.bq[id * 4 + 2]; for (let k = 0; k < per && n < 24; k++) { const u = per === 1 ? .42 + .2 * (n % 2) : mix(.10, .90, k / (per - 1)), p = pointOn(F, S, id, s.sk, u), on = sstep(-.03, .06, fill - u), w = Math.sin(PI * clamp(Math.pow(u, .75))) * .8 + .2, pl = Math.exp(-Math.pow((u - s.pu[0]) / .2, 2));
      s.greens.set([p[0], p[1], p[2], g * on * w * (.62 + .5 * s.pu[3] + .35 * pl * s.pu[2]) * (lit.length === 1 ? 105 : 330 / per)], n * 4); n++; } }
  s.gn = n; return s;
}
// a still pose, for tests, stills and tiles
function still(F, B, p = {}) {
  const { light = 2.36, lz = 1.15, open = 1, tilt = [0, 0], pulse = .7, flow = .45, lit = 1, level = 1, key = 1, sky = 1, turn = null } = p, s = blank(); let e = [0, 0, 0];
  for (let i = 0; i < NB; i++) { const ou = (i & 3) === 0 || (i & 3) === 3 ? 1 : 0, o = Array.isArray(open) ? open : [open, open, open, open], x = spine(F, B[ou], o, s.sk, i, p.closed || CLOSED); e = [Math.max(e[0], x[0] + 0), Math.max(e[1], x[1]), Math.min(e[2], x[2])];
    const f = turn === null ? turnFor(i, light) : turn; s.bp.set([f, f, f, 0], i * 4); const k = (i + 14) % 16; s.bq.set([k < lit ? level : 0, 1, 2, 0], i * 4); }
  s.light = [Math.cos(light), Math.sin(light), lz]; s.tilt = tilt; s.lens = [level, pulse, level, 1]; s.pu = [flow, .13, 1, pulse]; s.day = { key, sky }; if (p.inner) s.inner = p.inner; if (p.beam) s.beam = p.beam; if (p.zoom) s.zoom = p.zoom;
  return finish(F, B, s, e);
}
// ---------------------------------------------------------------- the life: dormant, waking, awake, falling asleep
// Nothing here is a recorded clip. A short score says when each cause happens; blades, core, light and camera are springs
// that answer it from wherever they are. So the pointer or a click can step in at any moment without a jump.
const PACE = {
  full:  { beam: .42, fly: .62, hit: 1.04, dub: 1.30, free: 1.86, wave: .30, reach: .20, dawn: .26, day: 1.05, end: 4.0, k: 1, zoom: .56, dusk: 0 },
  short: { beam: .00, fly: .17, hit: .17, dub: 9, free: .25, wave: .07, reach: .08, dawn: .04, day: .52, end: 1.2, k: 2.25, zoom: .80, dusk: .30 },
};
const isOuter = i => (i & 3) === 0 || (i & 3) === 3;
// where a blade stands on the clock, and how far that is from Petal 01: the light has to travel that far to reach it
const AWAY = Array.from({ length: NB }, (_, i) => { const k = ((i & 3) - 1.5) / 1.5, a = ANG[i >> 2] + k * .52, d = Math.abs(Math.atan2(Math.sin(a - ANG[0]), Math.cos(a - ANG[0]))); return clamp((d - .95) / (PI - .95)); });
const P01 = [.13, .055, 0, .10]; // petal 01 unlocks blade by blade, the lit one first

class Life {
  constructor(F, B) { this.F = F; this.B = B; this.s = blank(); this.t = 0; this.clock = 0; this.idle = 0; this.span = 150; this.mode = 'dormant'; this.kind = 'full'; this.ptr = null; this.hold = .35; this.calm = false; this.lit = 1;
    this.a = 2.5; this.lz = .5; this.tx = 0; this.ty = 0; this.near = 0; this.ph = .55; this.bpm = 50; this.day = 0; this.dv = 0; this.zoom = PACE.full.zoom; this.zv = 0;
    this.o = Array.from({ length: NB }, () => [0, 0, 0, 0]); this.v = Array.from({ length: NB }, () => [0, 0, 0, 0]); this.f = Array.from({ length: NB }, () => [0, 0, 0]);
    this.w = new Float32Array(NB); this.wv = new Float32Array(NB); this.q = new Float32Array(NB); this.qv = new Float32Array(NB); this.go = new Uint8Array(NB);
    this.lv = 0; this.fill = -.1; this.lens = 0; this.lf = 0; this.I = 0; this.Iz = 6; this.beam = 0; this.head = 0; this.by = -400; this.cy = 0; this.cyv = 0; this.cz = 0; this.czv = 0; this.hits = 0; this.shut = 1; this.had = 0; this.pt = 0; this.av = 0; this.o0 = new Float32Array(NB); this.z0 = 1; }
  wake(kind = 'full') { const P = PACE[kind], open = Math.max(...this.o.map(o => o[0])); this.kind = kind; this.mode = 'waking'; this.go.fill(0); this.hits = 0;
    // from a closed bud the light has to arrive first; from a half open flower it is still there, so go straight to the release
    this.t = open > .2 || this.lens > .5 ? P.free - .06 : 0; if (this.t) this.hits = 3; this.keep(); this.shut = 1 - sstep(.05, .7, open); }
  // where everything stood when someone stepped in: the new movement starts from here
  keep() { this.o.forEach((o, i) => { this.o0[i] = clamp(o[0], 0, 1.1); }); this.z0 = this.zoom; this.had = this.lens; }
  // back to the closed bud at once, for a replay
  reset() { const F = this.F, B = this.B, k = { ptr: this.ptr, calm: this.calm, lit: this.lit, manual: this.manual, span: this.span }; Object.assign(this, new Life(F, B), k); }
  play(kind) { this.reset(); this.kind = kind; this.zoom = PACE[kind].zoom; this.wake(kind); }
  sleep() { if (this.mode === 'sleeping' || this.mode === 'dormant') return; this.mode = 'sleeping'; this.t = 0; this.go.fill(0); this.ph = .05; this.keep(); }
  toggle() { this.mode === 'sleeping' || this.mode === 'dormant' ? this.wake(this.kind) : this.sleep(); }
  point(x, y) { this.ptr = { x, y }; this.pt = this.clock; } leave() { this.ptr = null; }
  // jump straight to the finished, awake flower (reduced motion, stills)
  settle() { this.mode = 'awake'; this.t = 99; this.day = 1; this.dv = 0; this.zoom = 1; this.zv = 0; this.lv = 1; this.fill = 1.3; this.lens = 1; this.lf = 1; this.I = 0; this.beam = .1; this.head = 0; this.by = -6; this.w.fill(1); this.wv.fill(0); this.q.fill(0); this.qv.fill(0); this.go.fill(1); this.cy = this.cz = this.cyv = this.czv = 0; for (let i = 0; i < NB; i++) { this.o[i] = [1, 1, 1, 1]; this.v[i] = [0, 0, 0, 0]; } this.aim(1); for (let i = 0; i < NB; i++) { const T = turnFor(i, this.a); this.f[i] = [T, T, T]; } }
  aim(f, dt) { // the lamp follows the pointer as quickly as in round 2, but it has weight: it gathers speed and settles
    const p = this.ptr, t = this.clock, still = this.calm, d = p ? Math.hypot(p.x, p.y) : 1, up = this.day, n = this.idle; const ta = p ? (d > .06 ? Math.atan2(p.y, p.x) : this.a) : 2.36 + (still ? 0 : .85 * Math.sin(n / 4.2)) + .14 * (1 - up);
    const da = Math.atan2(Math.sin(ta - this.a), Math.cos(ta - this.a)), w = 14 * (p ? mix(.35, 1, sstep(.04, .4, d)) : .8); if (f === 1) { this.a += da; this.av = 0; } else { this.av += (w * w * da - 2 * w * this.av) * dt; this.a += this.av * dt; } this.lz += (mix(.5, p ? 1.75 - Math.min(1, d) * .95 : 1.15, up) - this.lz) * f;
    this.tx += ((p ? -p.x * .34 : still ? 0 : .10 * Math.sin(n / 3.1)) * mix(.35, 1, up) - this.tx) * f; this.ty += ((p ? -p.y * .34 : still ? 0 : .07 * Math.sin(n / 3.9)) * mix(.35, 1, up) - this.ty) * f; this.near += ((p ? 1 - Math.min(1, d) : 0) - this.near) * f; }
  step(dt) { const n = Math.max(1, Math.ceil(dt / .0085)); for (let i = 0; i < n; i++) this.tick(dt / n); }
  tick(dt) {
    if (this.ptr && this.clock - this.pt > 20) this.ptr = null; // a pointer that has not moved for so long has probably left without saying so
    this.clock += dt; this.t += dt; if (this.mode === 'awake') this.idle += dt; else if (this.mode === 'dormant') this.idle = 0; const { mode, t } = this, P = PACE[this.kind], ease = r => 1 - Math.exp(-dt * r), rel = t - P.free;
    if (mode === 'dormant' && t > this.hold && !this.manual && !this.wait) { this.wake(this.kind); return; }
    if (mode === 'waking' && t > P.end) { this.mode = 'awake'; }
    if (mode === 'sleeping' && t > 3.0) { this.mode = 'dormant'; this.t = 0; this.hold = .8; this.go.fill(0); this.w.fill(0); }
    const waking = mode === 'waking', awake = mode === 'awake', sleeping = mode === 'sleeping', dormant = mode === 'dormant', kp = waking ? P.k : 1;
    this.aim(ease(7), dt);
    // ---- the beam: enters at the edge of the picture, gathers speed, falls into the core
    if (waking && t >= P.beam && t < P.hit) { const s = clamp((t - P.beam) / P.fly); if (this.by < -399) this.edge = this.span * this.zoom * 1.12; this.by = mix(-this.edge, -6, Math.pow(s, 1.7)); this.beam += (.75 - this.beam) * ease(18); this.head += (1 - this.head) * ease(16); }
    else { if (dormant || (waking && t < P.beam)) this.by = -400; else if (!sleeping) this.by = -6; this.head += (0 - this.head) * ease(waking ? 20 : 8);
      const b = this.beat(), T = waking ? (rel < 0 ? .62 : mix(.62, .10, sstep(.2, 1.0, rel * kp / P.k))) : awake ? .07 + .13 * this.supply() : 0; this.beam += (T - this.beam) * ease(waking ? 9 : sleeping ? 3.2 : 7); }
    // ---- the core takes the light: it is pushed, dips, and fills from below
    if (waking && this.hits === 0 && t >= P.hit) { this.hits = 1; this.cyv += 17 * Math.sqrt(kp); this.czv -= 24 * Math.sqrt(kp); this.ph = .02; for (let i = 0; i < NB; i++) for (let j = 1; j < 4; j++) this.v[i][j] -= .16 * j * Math.sqrt(kp); }
    if (waking && this.hits === 1 && t >= P.dub) { this.hits = 2; this.czv -= 11; for (let i = 0; i < NB; i++) for (let j = 1; j < 4; j++) this.v[i][j] -= .07 * j; }
    const kc = 420 * kp, cc = 19 * Math.sqrt(kp); this.cyv += (-kc * this.cy - cc * this.cyv) * dt; this.cy += this.cyv * dt; this.czv += (-kc * this.cz - cc * this.czv) * dt; this.cz += this.czv * dt;
    const on = (waking && t >= P.hit) || awake; this.lens += ((on ? 1 : sleeping ? .0 : 0) - this.lens) * ease(on ? 22 : sleeping ? mix(.2, 3.2, sstep(1.5, 2.3, t)) : 6); this.lf += ((on ? 1 : sleeping ? 1 : 0) - this.lf) * ease(on ? 15 * kp : 5);
    // ---- light inside the bud: up through the middle with the first beat, held, then handed to Petal 01
    let I = 0, z = 30; const pk = (c, a, b) => { const x = t - c; return x < 0 ? Math.exp(-x * x / (a * a)) : Math.exp(-x / b); };
    if (waking) { if (this.kind === 'full') { if (t > P.hit) I = 3000 * pk(P.hit + .07, .03, .15) + 2000 * pk(P.dub + .06, .03, .17) * (t > P.dub ? 1 : 0) + 330 * sstep(P.hit, P.hit + .2, t) * (1 - sstep(-.05, .1, rel)); if (rel > 0) I = 3400 * pk(P.free + .13, .07, .30) * (1 - sstep(.45, 1.15, rel)); z = t < P.dub ? mix(8, 46, sstep(P.hit, P.hit + .24, t)) : rel < 0 ? 34 : mix(34, 22, sstep(0, .5, rel)); }
      else if (t > P.hit) { I = 2600 * pk(P.hit + .06, .03, .16) * (1 - sstep(.3, .62, t)); z = 30; } }
    if (waking) I *= this.shut; // a flower that is still half open has no bud to light up
    if (sleeping) I = this.had * (1500 * Math.exp(-sq((t - 2.02) / .16)) + 620 * Math.exp(-sq((t - 2.30) / .13)));
    this.I += (I - this.I) * ease(60); this.Iz += (z - this.Iz) * ease(waking ? 26 * kp : 6);
    // ---- the lit blade fills behind its own unrolling
    const lit = waking ? rel > -.01 : awake; if (waking && rel > -.02 || awake) this.fill = Math.min(1.35, this.fill + dt * (awake ? 3 : mix(1.6, 3.4, sstep(0, .3, rel * kp)) * kp)); if (dormant || waking && rel < -.03) this.fill = -.1;
    this.lv += ((lit ? 1 : sleeping ? Math.min(this.lv, this.ember(t)) : 0) - this.lv) * ease(lit ? 16 * kp : 9);
    // ---- day breaks because the flower opened, and night falls because it closed
    { const T = waking ? Math.max(this.day, sstep(P.dawn, P.dawn + P.day, rel)) : awake ? 1 : sleeping ? Math.min(this.day, 1 - sstep(.55, 2.35, t)) : 0; this.day += (T - this.day) * ease(waking ? 14 * kp : 9); }
    { const T = waking && rel < 0 || dormant ? P.zoom : sleeping ? mix(this.z0, PACE[this.kind].zoom, sstep(.7, 2.8, t)) : 1, w = waking ? 4.3 * kp : 3.2; this.zv += (w * w * (T - this.zoom) - 1.9 * w * this.zv) * dt; this.zoom += this.zv * dt; }
    // ---- the blades
    const breath = this.ptr ? 1 : .955 + .035 * Math.sin(this.clock * TAU / 10), swell = waking && rel < 0 ? .020 * this.I / 3000 - .035 * sstep(P.dub + .16, P.free - .06, t) : 0;
    for (let i = 0; i < NB; i++) { const o = this.o[i], v = this.v[i], out = isOuter(i), p1 = i < 4; let G = 0, k0, z0, k1, z1;
      if (waking) { const at = p1 ? P01[i] / kp : P.wave + P.reach * Math.pow(AWAY[i], .92); if (rel >= at - .06 / kp && !this.go[i]) { this.go[i] = 1; if (o[0] < .5) { this.qv[i] += 8.5 * Math.sqrt(kp); } } if (rel >= at) G = breath; else G = this.go[i] ? this.o0[i] : this.o0[i] > .08 ? this.o0[i] : swell; k0 = (p1 ? 100 : 62) * kp * kp; z0 = .74; k1 = (p1 ? 250 : 190) * kp * kp; z1 = .54; if (rel < 0) { k0 *= 1.6; } }
      else if (awake) { G = breath; k0 = 100; z0 = .8; k1 = 250; z1 = .6; }
      else { // asleep: first a breath out, then all four petals fold together, the outer blades first, heavy, with their tips hanging back
        const at = (out ? .34 : .56) + (i === 2 ? .20 : 0) + .05 * (i >> 2 === 0 ? 1 : 0); G = !sleeping ? 0 : t < at ? this.o0[i] * (1 + .055 * sstep(0, .3, t)) : 0; k0 = 26; z0 = 1.02; k1 = 58; z1 = .92; }
      const c0 = 2 * z0 * Math.sqrt(k0), c1 = 2 * z1 * Math.sqrt(k1); v[0] += (k0 * (G - o[0]) - c0 * v[0]) * dt; for (let j = 1; j < 4; j++) v[j] += (k1 * (o[j - 1] - o[j]) - c1 * (v[j] - .30 * v[j - 1])) * dt; for (let j = 0; j < 4; j++) o[j] += v[j] * dt;
      // turning: a blade shows its white side as it opens, then finds the light. Root first, tip last.
      const gate = waking ? (this.go[i] ? sstep(.50, .92, o[0]) : this.w[i]) : awake ? 1 : 0, kw = waking ? 120 * kp * kp : sleeping ? 14 : 90; this.wv[i] += (kw * (gate - this.w[i]) - 1.75 * Math.sqrt(kw) * this.wv[i]) * dt; this.w[i] += this.wv[i] * dt;
      this.qv[i] += (-620 * kp * this.q[i] - 24 * Math.sqrt(kp) * this.qv[i]) * dt; this.q[i] += this.qv[i] * dt;
      const T = turnFor(i, this.a) * clamp(this.w[i], 0, 1.06) + this.q[i], f = this.f[i]; f[0] = T; f[1] += (f[0] - f[1]) * ease(26 * kp); f[2] += (f[1] - f[2]) * ease(17 * kp); }
    // ---- the heart: 50 beats a minute, up to 112 as the pointer comes close
    this.bpm += (50 + 62 * this.near * (awake ? 1 : 0) - this.bpm) * ease(1.6); if (awake || sleeping && t < 1.2 || waking && rel > 1.1 / kp) this.ph = (this.ph + dt * this.bpm / 60) % 1; else if (waking && rel > .9 / kp && rel <= 1.1 / kp) this.ph = 0; else this.ph = Math.min(this.ph + dt * .8, .70);
  }
  beat() { const b = (c, w) => Math.exp(-sq((this.ph - c) / w)); return Math.min(1, b(.12, .07) + .7 * b(.36, .08)); }
  supply() { const x = this.ph > .6 ? this.ph - 1 : this.ph; return Math.exp(-sq((x + .02) / .09)); }  // the pulse in the stone runs just ahead of the beat it causes
  ember(t) { return t < 1.5 ? 1 - .45 * sstep(.3, 1.4, t) : .55 * (1 - sstep(1.55, 2.25, t)); }
  // everything the renderer needs for this moment
  state() { const { F, B, s } = this; let e = [0, 0, 0]; const b = this.beat();
    for (let i = 0; i < NB; i++) { const x = spine(F, B[isOuter(i) ? 1 : 0], this.o[i], s.sk, i); e = [Math.max(e[0], x[0]), Math.max(e[1], x[1]), Math.min(e[2], x[2])]; s.bp.set([this.f[i][0], this.f[i][1], this.f[i][2], 0], i * 4); const k = (i + 14) % 16; s.bq.set([k < this.lit ? this.lv : 0, 1, k ? 2 : this.fill, 0], i * 4); }
    s.light = [Math.cos(this.a), Math.sin(this.a), this.lz]; s.tilt = [this.tx, this.ty]; s.core = [0, this.cy, this.cz]; const p = .5 + .5 * b; s.lens = [this.lens, p, Math.max(this.lens, .0), this.lf]; s.pu = [this.ph * 1.7 - .25, .13, 1, p];
    const d = this.day, K = PACE[this.kind].dusk; s.day = { key: mix(mix(.150, .52, K), 1, d), sky: mix(mix(.030, .32, K), 1, d), spec: mix(mix(7, 1.8, K), 1, sstep(0, .6, d)), room: mix(mix(.16, .5, K), 1, d) }; s.inner = [0, 0, this.Iz, this.I]; s.beam = [this.by, -420, this.beam, this.head]; s.zoom = this.zoom; return finish(F, B, s, e); }
}
const sq = x => x * x;
// ---------------------------------------------------------------- the stage: one canvas, its views, its clock and its budget
// Draws only what is on screen and only as finely as the screen can show. Zoom in on the canvas and the visible part is
// drawn again at full sharpness. If the graphics chip falls behind, the resolution gives way first, never the motion.
// Several boards can share one page and one graphics chip. They tell each other when they are on screen and what a frame costs:
// together they keep to about half of the chip at rest, make room for the one being touched, and wake one after another.
// Shaders are built by one board at a time, so that the next ones find them ready in the browser's cache.
class Crew { tell() {} look() { return { ms: 0, busy: false, waking: false, building: false }; } close() {} }
class Stage {
  constructor(cv, o) { this.cv = cv; cv.stage = this; this.o = o; this.q = 1; this.gpu = 0; this.n = 0; this.crop = null; this.rect = ''; this.still = 0; this.life = null; this.alive = true; this.fps = 0; this.crew = new Crew(); cv.style.opacity = 0;
    this.mq = matchMedia('(prefers-reduced-motion: reduce)'); this.onMq = () => { if (this.life) { this.life.calm = this.mq.matches; if (this.mq.matches) this.life.settle(); this.dirty = true; } }; this.mq.addEventListener('change', this.onMq);
    this.lost = e => { e.preventDefault(); this.R = null; }; this.back = () => this.start(); cv.addEventListener('webglcontextlost', this.lost); cv.addEventListener('webglcontextrestored', this.back);
    this.seen = true; this.io = new IntersectionObserver(e => { this.seen = e[e.length - 1].isIntersecting; }); this.io.observe(cv); this.start(); this.loop = this.loop.bind(this); this.raf = requestAnimationFrame(this.loop); }
  start() { const o = this.o; this.t0 = performance.now(); this.go = false; this.R = new Renderer(this.cv, o.form, { low: o.low, seed: o.seed, slate: o.slate }); this.tq = this.R.gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.qs = []; const R = this.R; if (document.fonts && document.fonts.load) document.fonts.load('500 60px "Red Hat Mono"', '0123456789').then(() => { if (this.R === R && !R.gl.isContextLost()) { R.numbers(); this.dirty = true; } }, () => {}); }
  stop() { this.alive = false; this.crew.close(); cancelAnimationFrame(this.raf); this.io.disconnect(); this.mq.removeEventListener('change', this.onMq); this.cv.removeEventListener('webglcontextlost', this.lost); const x = this.R && this.R.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }
  // where the board is on the real screen: zoom, and the part that can be seen (board units)
  where() { const { W, H } = this.o, c = this.box || (this.box = this.cv.parentElement); let z = 1, x = 0, y = 0, vw = innerWidth, vh = innerHeight, dpr = devicePixelRatio || 1; const b = c.getBoundingClientRect(); z = b.width / W; x = b.left; y = b.top;
    try { let w = window; while (w.frameElement && w.parent !== w) { const f = w.frameElement, r = f.getBoundingClientRect(), k = r.width / (f.offsetWidth || r.width); x = r.left + x * k; y = r.top + y * k; z *= k; w = w.parent; vw = w.innerWidth; vh = w.innerHeight; dpr = w.devicePixelRatio || dpr; } } catch (e) {}
    const x0 = clamp(-x / z, 0, W), y0 = clamp(-y / z, 0, H), x1 = clamp((vw - x) / z, 0, W), y1 = clamp((vh - y) / z, 0, H); return { k: z * dpr, x0, y0, x1, y1, id: [z, x, y].map(v => v.toFixed(1)).join() }; }
  place(now) { const { W, H } = this.o, p = this.where(); if (p.id !== this.rect) { this.rect = p.id; this.still = now; } const settled = now - this.still > 170, cap = (this.o.cap || 3.4e6) * this.q * this.q;
    // a board that stands small on the screen is drawn twice as fine, so that thin edges stay clean
    let r = { x: 0, y: 0, w: W, h: H }, k = clamp(p.k * this.q * clamp(2 - (p.k - .25) * 4, 1, 2), .08, 4); const vis = { w: p.x1 - p.x0, h: p.y1 - p.y0 };
    if (vis.w < 2 || vis.h < 2) return false;
    if (W * H * k * k > cap * .62 && vis.w * vis.h < W * H * .80) { if (settled) { const mx = vis.w * .03, my = vis.h * .03, x0 = Math.max(0, p.x0 - mx), y0 = Math.max(0, p.y0 - my); r = { x: x0, y: y0, w: Math.min(W, p.x1 + mx) - x0, h: Math.min(H, p.y1 + my) - y0 }; } else k = Math.min(k, Math.sqrt(cap * .5 / (W * H))); }
    k = Math.min(k, Math.sqrt(cap / (r.w * r.h)), 8192 / Math.max(r.w, r.h)); k = Math.max(k, 24 / Math.min(r.w, r.h));
    const w = Math.round(r.w * k), h = Math.round(r.h * k), key = [w, h, r.x.toFixed(1), r.y.toFixed(1), r.w.toFixed(1)].join(); if (key !== this.key) { this.key = key; if (this.cv.width !== w) this.cv.width = w; if (this.cv.height !== h) this.cv.height = h; const s = this.cv.style; s.left = r.x + 'px'; s.top = r.y + 'px'; s.width = r.w + 'px'; s.height = r.h + 'px'; }
    this.r = r; this.k = k; this.disp = p.k * W; return true; }
  // the views of this board, cut to the piece of it that is being drawn
  views() { const { r, k, cv } = this, out = []; for (const v of this.o.views) { const x0 = Math.max(v.x, r.x), y0 = Math.max(v.y, r.y), x1 = Math.min(v.x + v.w, r.x + r.w), y1 = Math.min(v.y + v.h, r.y + r.h); if (x1 - x0 < 1 || y1 - y0 < 1) continue;
      const X0 = Math.round((x0 - r.x) * k), X1 = Math.min(cv.width, Math.round((x1 - r.x) * k)), Y0 = Math.round((y0 - r.y) * k), Y1 = Math.min(cv.height, Math.round((y1 - r.y) * k)); if (X1 - X0 < 2 || Y1 - Y0 < 2) continue;
      const fx = ((x0 + x1) / 2 - v.x) / v.w * 2 - 1, fy = 1 - ((y0 + y1) / 2 - v.y) / v.h * 2; out.push({ ...v, x: X0, y: cv.height - Y1, w: X1 - X0, h: Y1 - Y0, asp: v.w / v.h, sub: [fx, fy, (x1 - x0) / v.w, (y1 - y0) / v.h] }); } return out; }
  loop(now) { const cv = this.cv; if (!this.alive) return; this.raf = requestAnimationFrame(this.loop); const R = this.R, L = this.life; if (!R) return;
    if (!R.ok) { const them = this.crew.look(now), me = { seen: this.seen, ms: 0, busy: false, waking: false }; if (!this.go) { this.crew.tell(now, me); this.go = true; this.t1 = now; } this.crew.tell(now, { ...me, building: true });
      let ok = false; try { ok = R.ready(); } catch (e) { this.R = null; this.o.fail && this.o.fail(e); return; } if (!ok) return; this.compiled = performance.now() - this.t1; if (!this.life) { this.life = new Life(R.F, R.shape); this.life.lit = this.o.lit || 1; this.life.manual = !!this.o.manual; this.life.span = (this.o.views[0].half || 150); if (this.o.awake) this.life.settle(); if (this.mq.matches) this.onMq(); this.o.ready && this.o.ready(this.life); } this.last = now; return; }
    if (this.o.pre && !this.pre) { this.pre = this.o.pre(R, this); this.last = now; if (!this.pre) return; this.key = ''; }
    if (!this.seen && !this.dirty) { this.last = now; this.crew.tell(now, { seen: false, ms: 0, busy: false, waking: false }); return; } if (this.mq.matches && !this.dirty && !L.ptr) { if (now - (this.last || 0) < 250) return; }
    // full speed while something happens; at rest about 30 a second, less when the board is small or the chip has other boards to draw
    const act = L.mode === 'waking' || L.mode === 'sleeping', busy = !this.frozen && (act || !!L.ptr && L.clock - L.pt < 1.2) || now - (this.touch || -1e4) < 900, them = this.crew.look(now), ms = this.low || 5; this.crew.tell(now, { seen: true, ms, busy, waking: L.mode === 'waking' });
    if (L.mode !== 'dormant') this.since = 0; else if (!this.since) this.since = now; L.wait = them.waking && now - this.since < 7000;
    const gap = busy ? 0 : clamp(2 * (ms + them.ms), this.disp < 700 ? 46 : 30, 95) * (them.busy && !them.waking ? 2 : 1); if (now - this.last < gap) return;
    const dt = Math.min(.05, (now - this.last) / 1000); this.fps += ((1000 / Math.max(1, now - this.last)) - this.fps) * .08; this.last = now; if (this.mq.matches) { L.aim(1); L.settle(); } else if (!this.frozen) L.step(dt * (this.speed || 1));
    const was = this.key, d = this.dirty; this.dirty = false; if (!this.place(now)) return; const quiet = this.frozen || this.mq.matches && !L.ptr; if (quiet && this.held && !d && was === this.key) return; this.held = quiet; this.o.frame && this.o.frame(L, this); this.time(() => R.draw(L.state(), this.views(), this.disp)); if (!this.n++) { cv.style.transition = 'opacity .16s ease-out'; cv.style.opacity = 1; } this.govern(now, busy); }
  time(f) { const gl = this.R.gl, x = this.tq; if (!x) return f(); while (this.qs.length && gl.getQueryParameter(this.qs[0], gl.QUERY_RESULT_AVAILABLE)) { const q = this.qs.shift(); if (!gl.getParameter(x.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; this.gpu += (ms - this.gpu) * (this.gpu ? .12 : 1); this.low = Math.min(ms, (this.low || ms) * 1.004); this.gn = (this.gn || 0) + 1; } gl.deleteQuery(q); }
    if (this.qs.length > 3) return f(); const q = gl.createQuery(); gl.beginQuery(x.TIME_ELAPSED_EXT, q); f(); gl.endQuery(x.TIME_ELAPSED_EXT); this.qs.push(q); }
  govern(now, busy) { if (now - (this.gt || 0) < 420) return; const first = !this.gt; this.gt = now; if (first) return; // at rest there is time for full sharpness; in motion a frame has to fit in 60 a second
    const lim = busy ? 13 : 24; let up = false, down = false; if (this.tq && this.gn > 6) { down = this.gpu > lim; up = this.gpu < lim * .62; } else if (!this.tq && busy) { down = this.fps < 45; up = this.fps > 57; }
    if (down) this.q = Math.max(.5, this.q * clamp(Math.sqrt(lim * .86 / this.gpu), .78, .96)); else if (up && this.q < 1) this.q = Math.min(1, this.q * 1.07); }
}
// ---------------------------------------------------------------- the flat mark: the same sixteen outlines, drawn as ink
// Shade fills a blade, light thins it to a line. Every end is a true half circle. Small sizes are redrawn, not scaled:
// 'full' sixteen blades, 'half' two parts to a petal, 'leaf' one part to a petal, with Petal 01 lit in each.
export { Stage };
