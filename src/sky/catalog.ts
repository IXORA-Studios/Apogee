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

export interface Shell { id: number; key: string; label: string; sub: string; n: number; alt: number; inc: number }

export interface Catalog {
  n: number;
  at: string;                         // when the data was fetched
  src: string;                        // where it came from ('fixture' = made-up sample data)
  t0: number;                         // ms; GPU times are seconds relative to this
  groups: GroupKey[];
  norad: Int32Array;
  name: string[];
  cospar: string[];
  group: Uint8Array;
  /** per satellite, 12 floats: n (rad/s), e, i, a (earth radii), raan0, argp0, M0, epoch (s rel t0), raanDot, argpDot, group, pad */
  gpu: Float32Array;
  counts: Record<string, number>;
  /** Starlink's shells, as flown now (tilt and height), largest first */
  shells: Shell[];
  rec(i: number): SatRec;
}

let cat: Catalog | null = null;
let inflight: Promise<Catalog | null> | null = null;
const listeners = new Set<() => void>();

export function catalog() { return cat; }
export function onCatalog(fn: () => void) { listeners.add(fn); if (cat) fn(); return () => listeners.delete(fn); }

let timer = 0;
export async function loadCatalog(url = 'data/sats.json'): Promise<Catalog | null> {
  if (inflight) return inflight;
  // fresh elements every 2 hours while the app stays open (CelesTrak's own cycle)
  if (!timer) timer = window.setInterval(() => loadCatalog(url), 2 * 3600e3);
  const run = async (): Promise<Catalog | null> => {
    try {
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) throw new Error(String(res.status));
      const d = checkSats(await res.json());
      if (!d) throw new Error('sats.json is not in the shape the app expects');
      cat = build(d);
      listeners.forEach(fn => fn());
      return cat;
    } catch (e) {
      console.warn('Apogee: no satellite data', e);
      return null;
    } finally {
      inflight = null;
    }
  };
  return (inflight = run());
}

/** Load the satellite list on first need; later calls do nothing while loading or loaded, and a failed load may be retried. */
export function needCatalog(url = 'data/sats.json'): Promise<Catalog | null> {
  if (cat) return Promise.resolve(cat);
  if (inflight) return inflight;
  return loadCatalog(url);
}

// The packed columns this file must have, in this order (scripts/fetch-data.mjs packSats). A changed layout is refused
// outright, and a row with a missing or impossible element is dropped, so a source change can't corrupt the globe quietly.
export const SAT_COLS = ['norad', 'name', 'cospar', 'epoch', 'mm', 'ecc', 'inc', 'raan', 'argp', 'ma', 'bstar', 'ndot', 'nddot', 'group'];
type SatFile = { at: string; src?: string; groups: GroupKey[]; sats: (number | string)[][] };
export function checkSats(d: any): (SatFile & { dropped: number }) | null {
  if (!d || typeof d !== 'object' || !Array.isArray(d.sats) || !Array.isArray(d.groups) || typeof d.at !== 'string') return null;
  if (d.cols && (d.cols.length !== SAT_COLS.length || d.cols.some((c: string, i: number) => c !== SAT_COLS[i]))) return null;
  const G = d.groups.length, num = (x: unknown) => typeof x === 'number' && isFinite(x);
  const sats = d.sats.filter((r: any) => Array.isArray(r) && r.length === 14 && num(r[0]) && typeof r[1] === 'string' && num(r[3]) && num(r[4]) && r[4] > 0
    && num(r[5]) && r[5] >= 0 && r[5] < 1 && [6, 7, 8, 9, 10, 11, 12].every(i => num(r[i])) && Number.isInteger(r[13]) && r[13] >= 0 && r[13] < G);
  if (sats.length !== d.sats.length) console.warn(`Apogee: ${d.sats.length - sats.length} satellites dropped (bad elements)`);
  return { at: d.at, src: d.src, groups: d.groups, sats, dropped: d.sats.length - sats.length };
}

function build(d: SatFile): Catalog {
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
  // Starlink shells by the tilt of their orbits; craft below 450 km are still climbing to, or leaving, a shell
  const slG = d.groups.indexOf('starlink'), bins: Record<string, { n: number; alts: number[]; inc: number }> = {};
  const keyOf = (inc: number, alt: number) => inc < 36 ? 'v3' : alt < 450 ? 'move' : Math.abs(inc - 43) < 2.5 ? '43' : Math.abs(inc - 53.1) < 1.6 ? '53' : Math.abs(inc - 70) < 2.5 ? '70' : Math.abs(inc - 97.6) < 2.5 ? '97' : 'other';
  const keys: string[] = new Array(n);
  for (let k = 0; k < n; k++) {
    if (group[k] !== slG) continue;
    const o = k * 12, inc = gpu[o + 2] / D2R, alt = (gpu[o + 3] - 1) * RE, key = keyOf(inc, alt);
    keys[k] = key; const b = bins[key] || (bins[key] = { n: 0, alts: [], inc: 0 }); b.n++; b.alts.push(alt); b.inc += inc;
  }
  const NAME: Record<string, string> = { '53': '53° shell', '43': '43° shell', '70': '70° shell', '97': 'Polar shell', 'v3': 'V3 (Starship-launched)', 'move': 'Climbing or leaving', 'other': 'Other tilts' };
  const shells: Shell[] = Object.entries(bins).map(([key, b]) => { b.alts.sort((x, y) => x - y); const alt = Math.round(b.alts[b.alts.length >> 1] / 5) * 5, inc = b.inc / b.n; return { id: 0, key, label: NAME[key], sub: (key === 'move' ? 'under 450 km' : '~' + alt + ' km · ' + inc.toFixed(1) + '°'), n: b.n, alt, inc }; })
    .sort((a, b) => (a.key === 'move' || a.key === 'other' ? 1 : 0) - (b.key === 'move' || b.key === 'other' ? 1 : 0) || b.n - a.n);
  shells.forEach((sh, i) => sh.id = i);
  const idOf: Record<string, number> = {}; shells.forEach(sh => idOf[sh.key] = sh.id);
  for (let k = 0; k < n; k++) gpu[k * 12 + 11] = keys[k] ? idOf[keys[k]] : -1;
  return { n, at: d.at, src: String(d.src || ''), t0, groups: d.groups, norad, name, cospar, group, gpu, counts, shells, rec };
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
