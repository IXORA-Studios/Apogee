// The one library of silhouettes: Explore's halls and the ring of launches both take theirs from here. A rocket is found by the
// name the launch data gives it. Sizes and the shapes made from them are in sizes.js, the drawn ones in public/silhouettes.
import { familyOfRocket } from '../explore/families.mjs';
import { SIZE, specOf, sizeOfSpec, isKnown, paint } from './sizes.js';
export { isKnown };

// rockets with a drawing of their own; every other one is made from its sizes ("#" and the id)
export const DRAWN = { 'falcon-1': 'falcon1', 'falcon-9': 'falcon9', 'falcon-heavy': 'heavy', starship: 'starship', 'new-glenn': 'newglenn', vulcan: 'vulcan', 'long-march-5': 'lm5', electron: 'electron', 'atlas-v': 'atlas', sls: 'sls', 'long-march-2c': 'lm2c', 'long-march-4b': 'lm4b', lvm3: 'lvm3', h3: 'h322', epsilon: 'epsilon', 'ariane-6': 'ariane',
  'space-shuttle': 'shuttle', 'starship-prototypes': 'shipproto', spaceshiptwo: 'shiptwo', pegasus: 'pegasus', 'new-shepard': 'shepard', 'orion-abort-test-booster': 'orionabort', 'gaganyaan-abort-test-booster': 'gaganabort' };
const made = new Map();
const PLATE_SIZE = [20, 20, 0, 0];   // a night's plate (keep/plate.js): 20 m across, hanging

/** the silhouette of a rocket, by its id; height and width in metres help when nobody has drawn it or written down its sizes */
export function silhouetteOf(id, h, d) { if (DRAWN[id]) return DRAWN[id]; const k = '#' + id; if (!made.has(k) || made.get(k).h !== h) { const s = specOf(id, h, d); made.set(k, { h, spec: s, size: sizeOfSpec(s) }); } return k; }
/** the same by the name in the launch data, which can say more than the family does (an H3-30 has no boosters) */
export function silhouetteFor(name, h, d) { if (/^H3-30/i.test(name || '')) return silhouetteOf('h3-30'); const f = familyOfRocket(name || ''); return silhouetteOf(f ? f.member : 'rocket', h, d); }
/** width, height, empty edge, and whether it stands on its foot */
export const sizeOf = k => (k[0] === '~' ? PLATE_SIZE : k[0] === '#' ? made.get(k).size : SIZE[k]);
export const specFor = k => made.get(k)?.spec;

/** the picture itself: a small file, or one painted now */
export async function pictureOf(k, px = 900) { if (k[0] === '#') return paint(specFor(k), px); const i = new Image(); i.src = 'silhouettes/' + k + '.webp'; await i.decode(); return i; }

/**
 * A silhouette as a flat picture of distances, 96 by 512 points, 32 steps from edge to edge: the ring draws its glowing edges
 * from these at any size.
 * @returns {Promise<{ data: Uint8Array, m: number }>} m: metres in one point
 */
export async function distancesOf(k) {
  const W = 96, H = 512, P = 17, S = 2, im = await pictureOf(k), [w, h, p] = sizeOf(k), m = Math.max((h - 2 * p) / (H - 2 * P), (w - 2 * p) / (W - 2 * P)), c = document.createElement('canvas'); c.width = W * S; c.height = H * S;
  const x = c.getContext('2d', { willReadFrequently: true }), q = S / m; x.imageSmoothingQuality = 'high'; x.drawImage(im, (W * S - w * q) / 2, (H - P) * S - (h - p) * q, w * q, h * q);
  const d = x.getImageData(0, 0, W * S, H * S).data, n = W * S, r = H * S, INF = 1e9;
  const edt = on => { const g = new Float32Array(n * r), f = new Float32Array(r), v = new Int32Array(r), z = new Float32Array(r + 1); for (let i = 0; i < n * r; i++) g[i] = (d[i * 4 + 3] > 150) === on ? INF : 0;
    const run = (o, st, L) => { for (let i = 0; i < L; i++) f[i] = g[o + i * st]; let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF; for (let i = 1; i < L; i++) { let s; do { const a = v[k]; s = (f[i] - f[a] + i * i - a * a) / (i - a) / 2; } while (s <= z[k] && --k > -1); k++; v[k] = i; z[k] = s; z[k + 1] = INF; } k = 0; for (let i = 0; i < L; i++) { while (z[k + 1] < i) k++; g[o + i * st] = (i - v[k]) ** 2 + f[v[k]]; } };
    for (let i = 0; i < n; i++) run(i, n, r); for (let j = 0; j < r; j++) run(j * n, 1, n); return g; };
  const a = edt(true), b = edt(false), o = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) { const t = (y * S + 1) * n + i * S + 1; o[y * W + i] = Math.max(0, Math.min(255, Math.round((.5 + (Math.sqrt(a[t]) - Math.sqrt(b[t])) / S / 32) * 255))); } return { data: o, m };
}
