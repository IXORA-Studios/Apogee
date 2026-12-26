// The paths flown and still to fly, drawn in the scene itself: under every craft, flame and cloud, and behind the planet where it is in
// the way (worked out for each pixel). They keep the same width on the screen at every distance: solid where it has flown, dotted ahead.
const VS = `#version 300 es
in vec2 aP; in vec2 aS; in vec4 aW; in float aA; in float aK; out vec2 vS; out vec4 vW; out float vA; flat out float vK;
void main(){ gl_Position = vec4(aP, 0., 1.); vS = aS; vW = aW; vA = aA; vK = aK; }`;
const FS = `#version 300 es
precision highp float; in vec2 vS; in vec4 vW; in float vA; flat in float vK; out vec4 o; uniform vec3 uEye; uniform float uC, uDpr; uniform vec3 uOn, uOff;
void main(){
  vec3 P = vW.xyz/vW.w; float L = length(P), b = dot(uEye, P/L), h = b*b - uC, w = vK > .5 ? 1. : .7;   // P: from the eye, in Earth radii
  if (h > 0.) { float t = -b - sqrt(h); if (t > 0. && t < L*.996 - 1e-6) discard; }
  float a = clamp(w*uDpr + .5 - abs(vS.y), 0., 1.)*vA;
  if (vK < .5) { float d = abs(mod(vS.x/uDpr, 7.) - 3.5); a *= clamp((1.6 - d)*uDpr + .5, 0., 1.); }
  if (a < .004) discard; o = vec4((vK > .5 ? uOn : uOff)*a, a);
}`;
/** what hides a line: the ground, 60 m lower than the sea. 600 m lower, as it was, a line that goes below the horizon seemed to end on the water in front of it */
export const GROUND = .99998;
const F = 13;
export class Lines {
  constructor(gl) {
    this.gl = gl; const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return x; }, p = this.p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('lines: ' + gl.getProgramInfoLog(p));
    this.u = {}; for (const n of ['uEye', 'uC', 'uDpr', 'uOn', 'uOff']) this.u[n] = gl.getUniformLocation(p, n);
    this.vao = gl.createVertexArray(); this.buf = gl.createBuffer(); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    let o = 0; for (const [n, k] of [['aP', 2], ['aS', 2], ['aW', 4], ['aA', 1], ['aK', 1]]) { const l = gl.getAttribLocation(p, n); if (l >= 0) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, k, gl.FLOAT, false, F * 4, o * 4); } o += k; }
    gl.bindVertexArray(null); this.V = new Float32Array(6 * F * 512); this.n = 0;
  }
  begin() { this.n = 0; }
  /** one stretch: pts [{ x, y, z (from the eye), a }], on: already flown. VP: the camera's matrix for points from the eye; W, H: the picture in its own pixels */
  add(pts, on, VP, W, H, near) {
    let run = 0, A = null; const wide = 3 * Math.max(1, near.dpr);
    const T = q => ({ q, x: VP[0] * q.x + VP[4] * q.y + VP[8] * q.z + VP[12], y: VP[1] * q.x + VP[5] * q.y + VP[9] * q.z + VP[13], w: VP[3] * q.x + VP[7] * q.y + VP[11] * q.z + VP[15] });
    for (const q of pts) {
      const B = T(q); if (A && (A.q.a > .004 || q.a > .004)) this.seg(A, B, on, W, H, wide, run); if (A && A.w > 0 && B.w > 0) run = (run + Math.hypot((B.x / B.w - A.x / A.w) * W / 2, (B.y / B.w - A.y / A.w) * H / 2)) % 7000; A = B;
    }
  }
  seg(A, B, on, W, H, wide, run) {
    // cut at the eye's plane, then at the picture's edges with some room, so a line that runs far out of sight stays exact
    const e = 1e-9; if (A.w < e && B.w < e) return; let u0 = 0, u1 = 1; const cut = (a, b) => { if (a < 0 && b < 0) return false; if (a < 0) u0 = Math.max(u0, a / (a - b)); else if (b < 0) u1 = Math.min(u1, a / (a - b)); return u0 < u1; };
    if (!cut(A.w - e, B.w - e)) return; const m = 1.2; for (const s of [1, -1]) if (!cut(m * A.w - s * A.x, m * B.w - s * B.x) || !cut(m * A.w - s * A.y, m * B.w - s * B.y)) return;
    const at = u => { const w = A.w + (B.w - A.w) * u, q = k => A.q[k] + (B.q[k] - A.q[k]) * u; return [(A.x + (B.x - A.x) * u) / w, (A.y + (B.y - A.y) * u) / w, q('x') / w, q('y') / w, q('z') / w, 1 / w, q('a')]; }, a = at(u0), b = at(u1);
    const dx = (b[0] - a[0]) * W / 2, dy = (b[1] - a[1]) * H / 2, l = Math.hypot(dx, dy); if (l < 1e-4) return; const nx = -dy / l, ny = dx / l, tx = dx / l, ty = dy / l;
    if ((this.n + 6) * F > this.V.length) { const V = new Float32Array(this.V.length * 2); V.set(this.V); this.V = V; }
    for (const [p, end, sd] of [[a, 0, 1], [a, 0, -1], [b, 1, 1], [b, 1, 1], [a, 0, -1], [b, 1, -1]]) {
      const o = this.n++ * F, ov = .5 * (end ? 1 : -1); this.V.set([p[0] + (nx * sd * wide + tx * ov) * 2 / W, p[1] + (ny * sd * wide + ty * ov) * 2 / H, run + end * l, sd * wide, p[2], p[3], p[4], p[5], p[6], on ? 1 : 0], o);
    }
  }
  /** eye: where the camera is (Earth radii); colours 0..1 */
  draw(eye, dpr, onC, offC) {
    if (!this.n) return; const gl = this.gl, u = this.u; gl.useProgram(this.p); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, this.V.subarray(0, this.n * F), gl.DYNAMIC_DRAW);
    gl.uniform3fv(u.uEye, eye); gl.uniform1f(u.uC, eye[0] * eye[0] + eye[1] * eye[1] + eye[2] * eye[2] - GROUND); gl.uniform1f(u.uDpr, dpr); gl.uniform3fv(u.uOn, onC); gl.uniform3fv(u.uOff, offC);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.TRIANGLES, 0, this.n); gl.enable(gl.DEPTH_TEST); gl.bindVertexArray(null);
  }
  dispose() { const gl = this.gl; gl.deleteProgram(this.p); gl.deleteBuffer(this.buf); gl.deleteVertexArray(this.vao); }
}
// where a path runs, once per launch: close together where it bends (the climb, the last turn), wide apart on the laps
const KEPT = new WeakMap();
/** P: the launch path; who: 'ship' | 'boost'; hang: metres a returning ship is drawn above its plotted path at time t. → [{ t, p }] in the view's axes */
export function route(P, who, hang, yup) {
  let K = KEPT.get(P); if (!K) KEPT.set(P, K = {}); if (K[who]) return K[who];
  const at = who === 'ship' ? P.at : P.booster.at, t0 = who === 'ship' ? 0 : P.booster.tSep, t1 = who === 'ship' ? P.tEnd : P.booster.tLand, C = who === 'ship' ? P.shipCatch : null, out = [];
  for (let t = t0; ;) { const p = yup(at(t).p), k = 1 + (hang ? hang(P, t) : 0) / (6371000 * Math.hypot(...p)); out.push({ t, p: p.map(x => x * k) }); if (t >= t1) break;
    const step = who === 'boost' ? 2 : t < (P.tS || 600) + 60 ? 2 : C != null && t >= C - 262 ? 1 : P.tEnt != null && t > P.tEnt - 60 ? 6 : 30; t = Math.min(t1, t + step); }
  return (K[who] = out);
}
