// The whole active catalogue as points on the globe's WebGL canvas, moved on the GPU every frame.
import type { Catalog } from './catalog';

const VS = `#version 300 es
precision highp float;
in vec4 a0; in vec4 a1; in vec4 a2;
uniform mat3 M; uniform vec2 C, VP; uniform float R, dpr, ts, th, lightPg, sel, show, hov, shell, slg, foc, lift; uniform vec4 hid;
uniform vec3 GC[10]; uniform float GA[10], GF[10];
uniform float persp; uniform mat4 PV; uniform vec3 eye;
out vec4 vC; out float vS;
void main() {
  // a0: n e i a   a1: raan0 argp0 M0 epoch   a2: raanDot argpDot group shell
  float dt = ts - a1.w, e = a0.y, W = a1.x + a2.x * dt, w = a1.y + a2.y * dt, Mm = mod(a1.z + a0.x * dt, 6.2831853);
  float E = Mm; for (int q = 0; q < 5; q++) E -= (E - e * sin(E) - Mm) / (1. - e * cos(E));
  vec2 po = a0.w * vec2(cos(E) - e, sqrt(1. - e * e) * sin(E));
  float cw = cos(w), sw = sin(w), cW = cos(W), sW = sin(W), ci = cos(a0.z), si = sin(a0.z);
  vec2 q1 = vec2(po.x * cw - po.y * sw, po.x * sw + po.y * cw);
  vec3 X = vec3(q1.x * cW - q1.y * ci * sW, q1.x * sW + q1.y * ci * cW, q1.y * si);
  vec3 p = vec3(X.x * cos(th) + X.y * sin(th), -X.x * sin(th) + X.y * cos(th), X.z);
  vec3 v = vec3(dot(p, M[0]), dot(p, M[1]), dot(p, M[2]));
  int g = int(a2.z + .5); float id = float(gl_VertexID);
  float hidden = (v.z < 0. && dot(v.xy, v.xy) < 1.) ? 1. : 0.;
  // the tilted, perspective globe: the point in its y-up world, hidden whenever the planet stands between it and the eye
  vec3 wy = vec3(p.x, p.z, -p.y), dv = wy - eye; float dl = length(dv);
  if (persp > .5) { vec3 u = dv / dl; float b = dot(eye, u), c = dot(eye, eye) - .998, ds = b * b - c, tt = -b - sqrt(max(ds, 0.)); hidden = (ds > 0. && tt > 0. && tt < dl) ? 1. : 0.; v.z = dot(wy, eye) / (length(wy) * length(eye)); }
  float a = GA[g] * show * (1. - hidden * .9) * mix(.55, 1., clamp(v.z * .5 + .5, 0., 1.));
  if (abs(id - sel) < .5 || abs(id - hid.x) < .5 || abs(id - hid.y) < .5 || abs(id - hid.z) < .5 || abs(id - hid.w) < .5) a = 0.;
  // a group or one Starlink shell chosen: it lifts (bigger, brighter), everything else falls back to a faint haze.
  // Pop-out follows the luminance gap between the chosen dots and the brightest of the rest (Waldner et al. 2017).
  float inF = GF[g]; if (shell >= 0. && abs(a2.z - slg) < .5) inF = abs(a2.w - shell) < .5 ? 1. : 0.;
  float isF = foc * inF, big = abs(id - hov) < .5 ? 2.4 : 1.;
  if (foc > .5) {
    if (isF < .5) a *= lightPg > .5 ? .09 : .06;
    else { a = min(1., a * 1.7 + .15); big *= lift; }
  }
  if (persp > .5) { if (hidden > .5) a *= smoothstep(1.2, 3.5, length(eye)); gl_Position = PV * vec4(dv, 1.); gl_Position.z = 0.; }
  else gl_Position = vec4((C + R * v.xy) / VP * 2. - 1., 0., 1.);
  vS = (g == 0 ? 3.2 : 1.7) * dpr * big * mix(.8, 1.15, clamp(v.z, 0., 1.));
  gl_PointSize = vS;
  vC = vec4(GC[g], a);
}`;

const FS = `#version 300 es
precision highp float;
in vec4 vC; in float vS; uniform float lightPg; out vec4 o;
void main() {
  vec2 q = gl_PointCoord * 2. - 1.; float r = dot(q, q); if (r > 1.) discard;
  float k = (1. - smoothstep(.35, 1., r)) * vC.a;
  o = vec4(vC.rgb * k, k);
}`;

// IXORA prism, one hue per family; deeper inks on a light page so every dot reads against pearl
const DARK: Record<string, [number, number, number, number]> = {
  stations: [.36, .95, .6, 1], starlink: [.62, .74, .98, .7], oneweb: [.78, .66, .97, .8], kuiper: [.98, .66, .52, .85],
  gps: [.98, .86, .5, .9], galileo: [.98, .86, .5, .9], glonass: [.98, .86, .5, .9], beidou: [.98, .86, .5, .9],
  science: [.42, .9, .72, .95], other: [.82, .82, .84, .45],
};
const LIGHT: Record<string, [number, number, number, number]> = {
  stations: [.08, .55, .32, 1], starlink: [.2, .32, .58, .62], oneweb: [.42, .28, .66, .75], kuiper: [.7, .33, .2, .8],
  gps: [.6, .45, .08, .85], galileo: [.6, .45, .08, .85], glonass: [.6, .45, .08, .85], beidou: [.6, .45, .08, .85],
  science: [.06, .5, .38, .9], other: [.3, .32, .34, .4],
};

export interface Swarm { draw(o: DrawOpts): void; }
export interface DrawOpts {
  M: number[]; C: [number, number]; VP: [number, number]; R: number; dpr: number; tMs: number; gmst: number;
  light: boolean; sel: number; hov: number; show: number; only: string[] | null; hide?: string[]; shell?: number; hidIdx?: number[]; lift?: number;
  // perspective (the tilted globe): PV maps eye-relative y-up world points to clip space; eye is the camera in that world
  PV?: number[]; eye?: number[];
}

export function makeSwarm(gl: WebGL2RenderingContext, cat: Catalog): Swarm | null {
  const sh = (t: number, s: string) => { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(x)); return null; } return x; };
  const v = sh(gl.VERTEX_SHADER, VS), f = sh(gl.FRAGMENT_SHADER, FS); if (!v || !f) return null;
  const pr = gl.createProgram()!; gl.attachShader(pr, v); gl.attachShader(pr, f); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(pr)); return null; }
  const vao = gl.createVertexArray()!; gl.bindVertexArray(vao);
  const buf = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, cat.gpu, gl.STATIC_DRAW);
  ['a0', 'a1', 'a2'].forEach((nm, k) => { const l = gl.getAttribLocation(pr, nm); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 48, k * 16); });
  gl.bindVertexArray(null);
  const U: Record<string, WebGLUniformLocation | null> = {};
  ['M', 'C', 'VP', 'R', 'dpr', 'ts', 'th', 'lightPg', 'sel', 'show', 'hov', 'GC', 'GA', 'GF', 'shell', 'slg', 'hid', 'foc', 'lift', 'persp', 'PV', 'eye'].forEach(k => U[k] = gl.getUniformLocation(pr, k));
  return {
    draw(o) {
      const pal = o.light ? LIGHT : DARK, gc = new Float32Array(30), ga = new Float32Array(10), gf = new Float32Array(10);
      cat.groups.forEach((g, k) => { const c = pal[g] || pal.other; gc.set(c.slice(0, 3), k * 3); ga[k] = o.hide && o.hide.includes(g) ? 0 : c[3]; gf[k] = o.only && o.only.includes(g) ? 1 : 0; });
      gl.useProgram(pr); gl.bindVertexArray(vao);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, o.light ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE);
      gl.uniformMatrix3fv(U.M, false, o.M); gl.uniform2f(U.C, o.C[0], o.C[1]); gl.uniform2f(U.VP, o.VP[0], o.VP[1]);
      gl.uniform1f(U.R, o.R); gl.uniform1f(U.dpr, o.dpr); gl.uniform1f(U.ts, (o.tMs - cat.t0) / 1000); gl.uniform1f(U.th, o.gmst);
      gl.uniform1f(U.lightPg, o.light ? 1 : 0); gl.uniform1f(U.sel, o.sel); gl.uniform1f(U.hov, o.hov); gl.uniform1f(U.show, o.show);
      gl.uniform3fv(U.GC, gc); gl.uniform1fv(U.GA, ga); gl.uniform1fv(U.GF, gf); gl.uniform1f(U.foc, o.only ? 1 : 0); gl.uniform1f(U.lift, o.lift ?? 2);
      const h = (o.hidIdx || []).concat([-9, -9, -9, -9]); gl.uniform4f(U.hid, h[0], h[1], h[2], h[3]);
      gl.uniform1f(U.shell, o.shell ?? -1); gl.uniform1f(U.slg, cat.groups.indexOf('starlink'));
      gl.uniform1f(U.persp, o.PV ? 1 : 0); if (o.PV) { gl.uniformMatrix4fv(U.PV, false, o.PV); gl.uniform3fv(U.eye, o.eye!); }
      gl.drawArrays(gl.POINTS, 0, cat.n);
      gl.disable(gl.BLEND); gl.bindVertexArray(null);
    },
  };
}
