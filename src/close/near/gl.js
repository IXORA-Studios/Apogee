// Small WebGL2 helpers and matrices for the near stage. No library.
export const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\nprecision highp sampler3D;\nprecision highp sampler2DShadow;\n';
/** A shader program that the browser may finish in the background: ok() says when it can be used, use() waits if it has to. */
export function program(gl, vs, fs, name) {
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, HEAD + s); gl.compileShader(x); return x; }, a = sh(gl.VERTEX_SHADER, vs), b = sh(gl.FRAGMENT_SHADER, fs), p = gl.createProgram(), par = gl.getExtension('KHR_parallel_shader_compile');
  gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p); const o = { p, u: null, ok: () => !!o.u || !par || !!gl.getProgramParameter(p, par.COMPLETION_STATUS_KHR) };
  o.link = () => { if (o.u) return o; if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(name + ': ' + (gl.getShaderInfoLog(a) || '') + (gl.getShaderInfoLog(b) || '') + gl.getProgramInfoLog(p)); gl.deleteShader(a); gl.deleteShader(b); o.u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const q = gl.getActiveUniform(p, i); o.u[q.name.replace('[0]', '')] = gl.getUniformLocation(p, q.name); } return o; };
  o.use = () => { o.link(); gl.useProgram(p); return o.u; }; return o;
}
export const V = { sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nrm: a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; } };
export const M = {
  mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; },
  persp(fy, as, n, f, ox = 0, oy = 0) { const t = 1 / Math.tan(fy / 2); return new Float32Array([t / as, 0, 0, 0, 0, t, 0, 0, ox, oy, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]); },
  ortho(r, t, n, f) { return new Float32Array([1 / r, 0, 0, 0, 0, 1 / t, 0, 0, 0, 0, -2 / (f - n), 0, 0, 0, -(f + n) / (f - n), 1]); },
  /** rotation by `an` radians about the unit axis a through the point p */
  turn(p, a, an) { const [x, y, z] = a, c = Math.cos(an), s = Math.sin(an), k = 1 - c, R = [c + x * x * k, y * x * k + z * s, z * x * k - y * s, x * y * k - z * s, c + y * y * k, z * y * k + x * s, x * z * k + y * s, y * z * k - x * s, c + z * z * k], q = [0, 1, 2].map(i => p[i] - (R[i] * p[0] + R[3 + i] * p[1] + R[6 + i] * p[2])); return new Float32Array([R[0], R[1], R[2], 0, R[3], R[4], R[5], 0, R[6], R[7], R[8], 0, ...q, 1]); },
  inv(m) { const A = [0, 1, 2, 3].map(r => [0, 1, 2, 3].map(c => m[c * 4 + r]).concat([0, 1, 2, 3].map(c => +(c === r)))), o = new Float32Array(16); for (let i = 0; i < 4; i++) { let p = i; for (let r = i; r < 4; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; [A[i], A[p]] = [A[p], A[i]]; const d = A[i][i]; A[i] = A[i].map(v => v / d); for (let r = 0; r < 4; r++) if (r !== i) { const f = A[r][i]; A[r] = A[r].map((v, k) => v - f * A[i][k]); } } for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = A[r][4 + c]; return o; },
  look(e, c, up) { const z = V.nrm(V.sub(e, c)), x = V.nrm(V.cross(up, z)), y = V.cross(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -V.dot(x, e), -V.dot(y, e), -V.dot(z, e), 1]); },
};
export function tex(gl, w, h, ifmt, fmt, type, filter = gl.LINEAR) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, ifmt, w, h); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; }
export function fbo(gl, col, dep) { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); if (col) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, col, 0); if (dep) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, dep, 0); return f; }
export const FULL = 'out vec2 vQ; void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vQ = p; gl_Position = vec4(p*2. - 1., 0., 1.); }';

// what the surroundings look like in any direction, blurred by roughness: sky over ground, the Earth from space, or the pale studio (uStudio: how bright)
export const ENV = `
uniform vec3 uSkyZ, uSkyH, uGnd, uSun, uSunC, uUp, uRim; uniform float uStudio, uDip;
vec3 env(vec3 d, float r){ float dy = dot(d, uUp) + uDip;
  float w = mix(.004, .75, r), up = smoothstep(-w, w, dy);
  vec3 sky = mix(uSkyH, uSkyZ, sqrt(clamp(dy*mix(1., .8, r) + r*.12, 0., 1.))), gnd = mix(uSkyH*.92, uGnd, smoothstep(-.02, .34 + r, -dy))*mix(1., .8, clamp(-dy, 0., 1.));
  vec3 c = mix(gnd, sky, up);
  if (uStudio > 0.) {   // one big soft window top left, a pale floor, a dark far side
    float k = dot(d, uSun), win = smoothstep(.66 - r*.8, .82 + r*.35, k)*mix(6., 2.1, r), rim = smoothstep(.40 - r*.5, .95, dot(d, uRim))*mix(2.8, .7, r);
    c = mix(vec3(.26, .255, .245), vec3(1.0, .99, .965), smoothstep(-.55 - r, .95 + r, dy*.7 + k*.75)) + win*vec3(1., .985, .96) + rim*vec3(.86, .92, 1.); c *= uStudio;
  }
  return c;
}`;
