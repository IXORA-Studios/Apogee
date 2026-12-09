// Every active satellite, from the packed CelesTrak file the deploy job writes (public/data/sats.json).
// The swarm is moved on the GPU from its elements (Kepler plus the J2 drift of the orbit plane);
// a single chosen craft is placed exactly with SGP4 (satellite.js) on the CPU.
import { json2satrec } from 'sat-js/io.js';
import { propagate, gstime } from 'sat-js/propagation.js';
import type { SatRec } from 'sat-js/propagation/SatRec.js';

export const RE = 6378.137;           // km, the WGS-72 radius SGP4 works in
const MU = 398600.4418, J2 = 1.08262668e-3, D2R = Math.PI / 180;

export type GroupKey = 'stations' | 'starlink' | 'oneweb' | 'kuiper' | 'gps' | 'galileo' | 'glonass' | 'beidou' | 'science' | 'other';

export const GROUP_LABEL: Record<GroupKey, string> = {
  stations: 'Space station', starlink: 'Starlink', oneweb: 'OneWeb', kuiper: 'Kuiper', gps: 'GPS',
  galileo: 'Galileo', glonass: 'GLONASS', beidou: 'BeiDou', science: 'Science', other: 'Satellite',
};

export interface Catalog {
  n: number;
  at: string;                         // when the data was fetched
  t0: number;                         // ms; GPU times are seconds relative to this
  groups: GroupKey[];
  norad: Int32Array;
  name: string[];
  cospar: string[];
  group: Uint8Array;
  /** per satellite, 12 floats: n (rad/s), e, i, a (earth radii), raan0, argp0, M0, epoch (s rel t0), raanDot, argpDot, group, pad */
  gpu: Float32Array;
  counts: Record<string, number>;
  rec(i: number): SatRec;
}

let cat: Catalog | null = null;
const listeners = new Set<() => void>();

export function catalog() { return cat; }
export function onCatalog(fn: () => void) { listeners.add(fn); if (cat) fn(); return () => listeners.delete(fn); }

let timer = 0;
export async function loadCatalog(url = 'data/sats.json'): Promise<Catalog | null> {
  // fresh elements every 2 hours while the app stays open (CelesTrak's own cycle)
  if (!timer) timer = window.setInterval(() => loadCatalog(url), 2 * 3600e3);
  try {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error(String(res.status));
    const d = await res.json();
    cat = build(d);
    listeners.forEach(fn => fn());
    return cat;
  } catch (e) {
    console.warn('Apogee: no satellite data', e);
    return null;
  }
}

function build(d: { at: string; groups: GroupKey[]; sats: (number | string)[][] }): Catalog {
  const rows = d.sats, n = rows.length, t0 = Date.now();
  const norad = new Int32Array(n), group = new Uint8Array(n), gpu = new Float32Array(n * 12);
  const name: string[] = new Array(n), cospar: string[] = new Array(n), recs: (SatRec | undefined)[] = new Array(n);
  const counts: Record<string, number> = {};
  for (let k = 0; k < n; k++) {
    const [id, nm, cs, ep, mm, e, inc, raan, argp, ma, , , , g] = rows[k] as [number, string, string, number, number, number, number, number, number, number, number, number, number, number];
    norad[k] = id; name[k] = nm; cospar[k] = cs; group[k] = g;
    counts[d.groups[g]] = (counts[d.groups[g]] || 0) + 1;
    const nn = mm * 2 * Math.PI / 86400, a = Math.cbrt(MU / (nn * nn)), p = a * (1 - e * e), ci = Math.cos(inc * D2R);
    const k2 = 1.5 * J2 * (RE / p) ** 2 * nn;
    const o = k * 12;
    gpu[o] = nn; gpu[o + 1] = e; gpu[o + 2] = inc * D2R; gpu[o + 3] = a / RE;
    gpu[o + 4] = raan * D2R; gpu[o + 5] = argp * D2R; gpu[o + 6] = ma * D2R; gpu[o + 7] = (ep * 1000 - t0) / 1000;
    gpu[o + 8] = -k2 * ci; gpu[o + 9] = 0.5 * k2 * (5 * ci * ci - 1); gpu[o + 10] = g;
  }
  const rec = (k: number) => {
    let r = recs[k];
    if (!r) {
      const row = rows[k] as [number, string, string, number, number, number, number, number, number, number, number, number, number, number];
      r = recs[k] = json2satrec({
        OBJECT_NAME: row[1], OBJECT_ID: row[2], EPOCH: new Date(row[3] * 1000).toISOString().replace('Z', ''),
        MEAN_MOTION: row[4], ECCENTRICITY: row[5], INCLINATION: row[6], RA_OF_ASC_NODE: row[7], ARG_OF_PERICENTER: row[8],
        MEAN_ANOMALY: row[9], BSTAR: row[10], MEAN_MOTION_DOT: row[11], MEAN_MOTION_DDOT: row[12],
        NORAD_CAT_ID: row[0], ELEMENT_SET_NO: 999, EPHEMERIS_TYPE: 0, CLASSIFICATION_TYPE: 'U',
      });
    }
    return r;
  };
  return { n, at: d.at, t0, groups: d.groups, norad, name, cospar, group, gpu, counts, rec };
}

export const gmst = (tMs: number) => gstime(new Date(tMs));

/** Earth-fixed position in earth radii (x to 0° lon, z north), exact SGP4; null if the orbit has decayed. */
export function ecef(i: number, tMs: number, rot = tMs): [number, number, number] | null {
  if (!cat) return null;
  const pv = propagate(cat.rec(i), new Date(tMs));
  const p = pv && pv.position;
  if (!p || typeof p === 'boolean' || !isFinite(p.x)) return null;
  const g = gmst(rot), c = Math.cos(g), s = Math.sin(g);
  return [(p.x * c + p.y * s) / RE, (-p.x * s + p.y * c) / RE, p.z / RE];
}

/** Height (km), speed (km/h), period (min) and tilt (°) right now, from SGP4. */
export function facts(i: number, tMs: number) {
  if (!cat) return null;
  const r = cat.rec(i), pv = propagate(r, new Date(tMs));
  const p = pv && pv.position, v = pv && pv.velocity;
  if (!p || !v || typeof p === 'boolean' || typeof v === 'boolean') return null;
  const rr = Math.hypot(p.x, p.y, p.z);
  return { alt: Math.round(rr - RE), speed: Math.round(Math.hypot(v.x, v.y, v.z) * 3600 / 100) * 100, period: 2 * Math.PI / r.no, inc: r.inclo / D2R };
}

/** The swarm's positions at one moment, on the CPU, the same maths as the GPU: for picking. */
export function swarmAt(tMs: number, out?: Float32Array) {
  if (!cat) return null;
  const n = cat.n, g = cat.gpu, P = out && out.length === n * 3 ? out : new Float32Array(n * 3);
  const ts = (tMs - cat.t0) / 1000, th = gmst(tMs), ct = Math.cos(th), st = Math.sin(th);
  for (let k = 0; k < n; k++) {
    const o = k * 12, dt = ts - g[o + 7], e = g[o + 1], i = g[o + 2], a = g[o + 3];
    const W = g[o + 4] + g[o + 8] * dt, w = g[o + 5] + g[o + 9] * dt, M = g[o + 6] + g[o] * dt;
    let E = M; for (let q = 0; q < 5; q++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    const cE = Math.cos(E), sE = Math.sin(E), xo = a * (cE - e), yo = a * Math.sqrt(1 - e * e) * sE;
    const cw = Math.cos(w), sw = Math.sin(w), cW = Math.cos(W), sW = Math.sin(W), ci = Math.cos(i), si = Math.sin(i);
    const x1 = xo * cw - yo * sw, y1 = xo * sw + yo * cw;
    const X = x1 * cW - y1 * ci * sW, Y = x1 * sW + y1 * ci * cW, Z = y1 * si;
    P[k * 3] = X * ct + Y * st; P[k * 3 + 1] = -X * st + Y * ct; P[k * 3 + 2] = Z;
  }
  return P;
}

export function find(q: string, limit = 30): number[] {
  if (!cat || !q.trim()) return [];
  const s = q.trim().toUpperCase(), num = /^\d+$/.test(s) ? Number(s) : -1, hits: number[] = [];
  for (let k = 0; k < cat.n && hits.length < limit; k++) if (cat.norad[k] === num || cat.name[k].includes(s)) hits.push(k);
  return hits;
}

export function indexOfNorad(id: number) {
  if (!cat) return -1;
  for (let k = 0; k < cat.n; k++) if (cat.norad[k] === id) return k;
  return -1;
}
