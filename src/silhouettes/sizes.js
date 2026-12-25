// How large every silhouette is. Some are drawn (public/silhouettes, sizes in SIZE); every other rocket gets one made here
// from its sizes, so a rocket that flies for the first time has one at once, without anybody drawing it.

// size of each drawn outline in metres: width, height, the empty edge round it, and whether it stands on its foot
export const SIZE = { falcon1: [4.28, 22.8, 0.753, 1], falcon9: [14.06, 74.98, 2.474, 1], heavy: [19.23, 102.56, 3.385, 1], starship: [26.14, 139.43, 4.601, 1], newglenn: [20.67, 110.26, 3.639, 1], vulcan: [14.15, 75.48, 2.491, 1], lm5: [16.89, 90.08, 2.973, 1], electron: [3.62, 19.28, 0.636, 1], atlas: [11.46, 61.11, 2.017, 1], sls: [27.1, 144.52, 4.769, 1], lm2c: [8.78, 46.81, 1.545, 1], lm4b: [9.2, 49.06, 1.619, 1], lvm3: [17.56, 93.64, 3.09, 1], h322: [16.66, 88.86, 2.932, 1], epsilon: [6.37, 33.97, 1.121, 1], ariane: [19.97, 106.53, 3.515, 1], iss: [114.904, 89.504, 3.252, 0], tiangong: [48.366, 59.466, 1.683, 0], haven1: [16.886, 19.186, 0.543, 0], starlab: [36.676, 20.576, 1.038, 0], axiom: [35.828, 31.628, 1.014, 0], skylab: [38.796, 27.53, 1.098, 0], salyut7: [31.588, 19.988, 0.894, 0], mir: [37.994, 31.848, 1.075, 0], voyager: [10.409, 9.633, 0.295, 0], newhorizons: [4.547, 2.987, 0.129, 0], perseverance: [3.956, 2.419, 0.112, 1], curiosity: [3.829, 2.412, 0.108, 1], hubble: [12.534, 17.387, 0.492, 0], jwst: [22.487, 13.523, 0.636, 0], chandra: [20.67, 17.552, 0.585, 0], haven2: [46.948, 48.548, 1.374, 0], orbitalreef: [33.708, 32.974, 0.954, 0], tiangong1: [19.398, 17.298, 0.549, 0], orion: [20.458, 9.758, 0.579, 0], kuiper: [16.748, 3.748, 0.474, 0], oneweb: [5.088, 1.813, 0.144, 0], clipper: [32.118, 12.916, 0.909, 0], lucy: [18.126, 8.226, 0.513, 0], osiris: [7.443, 6.637, 0.211, 0], mro: [14.517, 6.637, 0.411, 0], odyssey: [15.396, 5.374, 0.436, 0], swift: [6.686, 6.818, 0.193, 0], nustar: [4.53, 13.462, 0.381, 0], parker: [5.549, 5.846, 0.165, 0], soho: [10.07, 5.007, 0.285, 0], sdo: [6.996, 4.716, 0.198, 0], ace: [8.798, 2.238, 0.249, 0], ibex: [1.166, 0.826, 0.033, 0], imap: [5.879, 2.236, 0.166, 0], tracers: [5.639, 2.839, 0.16, 0], landsat: [11.925, 4.6, 0.337, 0], gracefo: [9.031, 1.621, 0.256, 0], jason3: [10.176, 4.112, 0.288, 0], suomi: [10.123, 5.793, 0.286, 0], dreamchaser: [8.024, 9.54, 0.27, 1], shuttle: [27.208, 60.208, 1.704, 1], shipproto: [18.274, 54.306, 1.537, 1], shiptwo: [11.594, 21.094, 0.597, 1], pegasus: [7.718, 17.983, 0.509, 1], shepard: [7.116, 19.724, 0.558, 1], orionabort: [6.68, 29.68, 0.84, 1], gaganabort: [5.988, 36.888, 1.044, 1], starlink_v1: [11.013, 3.423, 0.312, 0], starlink_v15: [10.695, 3.405, 0.303, 0], starlink_v2: [30.422, 6.522, 0.861, 0], starlink_v3: [46.11, 9.97, 1.305, 0], change: [8.692, 5.199, 0.246, 1], person: [0.738, 3.92, 0.139, 1] };

/* height, core width, where the upper stages begin, their width, fairing width and length, booster width and height, extras
   extras: t escape tower, c cone-shaped boosters (Soyuz), w wide first stage (Proton), f fins at the foot, l legs and grid fins, b blunt nose */
const SPEC = {
  'h3-30': [57.2, 5.2, 0, 5.2, 5.2, 16.4],
  'long-march-3': [43.8, 3.35, 32, 3, 3, 7.3], 'long-march-3a': [52.5, 3.35, 34, 3, 3.35, 8.9], 'long-march-3b': [56.3, 3.35, 34, 3, 4, 9.6, 2.25, 16.1], 'long-march-3c': [55.6, 3.35, 34, 3, 4, 9.6, 2.25, 16.1],
  'long-march-2d': [38.3, 3.35, 0, 3.35, 3.35, 6.9], 'long-march-2f': [62, 3.35, 0, 3.35, 3.8, 10.5, 2.25, 15.3, 't'], 'long-march-4c': [45.8, 3.35, 35, 2.9, 3.8, 11], 'long-march-6': [29, 3.35, 15, 2.25, 2.25, 5.7], 'long-march-6a': [50, 3.35, 0, 3.35, 4.2, 12, 2, 15], 'long-march-6c': [43, 3.35, 0, 3.35, 4.2, 11],
  'long-march-7': [53.1, 3.35, 0, 3.35, 4.2, 12.7, 2.25, 27], 'long-march-7a': [60.1, 3.35, 41, 3, 4.2, 12.7, 2.25, 27], 'long-march-5b': [53.7, 5, 0, 5, 5.2, 20.5, 3.35, 27.6], 'long-march-8': [50.3, 3.35, 32, 3, 4.2, 12, 2.25, 26], 'long-march-8a': [50.5, 3.35, 0, 3.35, 5.2, 13], 'long-march-11': [20.8, 2, 14.5, 1.4, 2, 5.7],
  'long-march-12': [62, 3.8, 0, 3.8, 5.2, 13], 'long-march-12a': [69, 3.8, 0, 3.8, 5.2, 13, 0, 0, 'l'], 'long-march-12b': [72, 4.2, 0, 4.2, 5.2, 13, 0, 0, 'l'], 'long-march-10b': [63, 5, 0, 5, 5.2, 14, 0, 0, 'l'],
  kuaizhou: [20, 1.4, 0, 1.4, 1.2, 3], 'kuaizhou-1a': [19.4, 1.4, 0, 1.4, 1.2, 3], 'kuaizhou-11': [25, 2.2, 0, 2.2, 2.2, 6], 'kinetica-1': [30, 2.65, 0, 2.65, 2.65, 7], 'kinetica-2': [52, 3.35, 0, 3.35, 4.2, 11, 3.35, 33],
  'angara-1-2': [41.5, 2.9, 25.7, 2.66, 2.9, 10], 'angara-a5': [55.4, 2.9, 27, 3.6, 4.35, 15, 2.9, 26],
  'soyuz-u': [51, 2.95, 27, 2.66, 3, 10, 2.68, 19.6, 'ct'], soyuz: [49.5, 2.95, 27, 2.66, 3, 10, 2.68, 19.6, 'ct'], 'soyuz-fg': [49.5, 2.95, 27, 2.66, 3, 10, 2.68, 19.6, 'ct'], 'molniya-m': [43.4, 2.95, 27, 2.66, 2.7, 8, 2.68, 19.6, 'c'], 'soyuz-2-1a': [46.3, 2.95, 27, 2.66, 3.7, 8, 2.68, 19.6, 'c'], 'soyuz-2-1b': [46.3, 2.95, 27, 2.66, 4.1, 11, 2.68, 19.6, 'c'], 'soyuz-2-1v': [44, 2.95, 27, 2.66, 3, 8],
  'ariane-4': [58.7, 3.8, 41, 2.6, 4, 9.6, 2.2, 19], 'ariane-5': [54, 5.4, 0, 5.4, 5.4, 17, 3.05, 31.6], vulcan: [61.6, 5.4, 0, 5.4, 5.4, 15.5, 1.6, 22],
  'ceres-1': [20, 1.4, 0, 1.4, 1.6, 4], 'ceres-2': [30, 2.2, 0, 2.2, 2.9, 7], gslv: [49, 2.8, 0, 2.8, 4, 8.5, 2.1, 19.7], 'h-iia': [53, 4, 0, 4, 4.07, 12, 2.5, 15.1], 'h-iib': [56.6, 5.2, 38, 4, 5.1, 15, 2.5, 15.1],
  'zhuque-1': [19, 1.35, 0, 1.35, 1.35, 3.5], 'zhuque-2': [55.9, 3.35, 0, 3.35, 4.2, 10], 'zhuque-3': [76.6, 4.5, 0, 4.5, 5.2, 14, 0, 0, 'l'], nuri: [47.2, 3.5, 23, 2.6, 2.7, 7], 'gravity-1': [31, 2.65, 0, 2.65, 4.2, 11.5, 2.65, 15],
  vega: [29.9, 3, 11.2, 1.9, 2.6, 7.9], 'vega-c': [34.8, 3.4, 13.5, 2.4, 3.3, 9.3], spectrum: [28, 2, 0, 2, 2.5, 6.5], 'pallas-1': [49.6, 3.35, 0, 3.35, 4.2, 11, 0, 0, 'l'], 'smart-dragon-1': [19.2, 1.2, 0, 1.2, 1.2, 3], 'smart-dragon-3': [32, 2.65, 0, 2.65, 3.35, 8.5], 'vikram-i': [20, 1.7, 9, 1.3, 1.7, 5],
  'atlas-ii': [47.5, 3.05, 0, 3.05, 4.2, 12, 1.02, 13.6], 'atlas-iii': [52.8, 3.05, 0, 3.05, 4.2, 12], 'soyuz-5': [65.3, 4.1, 0, 4.1, 5.2, 15], 'minotaur-i': [19.2, 1.67, 7.5, 1.3, 1.27, 3.8], 'minotaur-c': [27.9, 2.36, 9, 1.28, 2.34, 7], 'minotaur-iv': [23.9, 2.36, 0, 2.36, 2.34, 6.4], minotaur: [23.9, 2.36, 0, 2.36, 2.34, 6.4], 'minotaur-v': [24.6, 2.36, 0, 2.36, 2.34, 6.4],
  'tianlong-2': [32.8, 3.35, 0, 3.35, 3.35, 8], 'tianlong-3': [72, 3.8, 0, 3.8, 5.2, 14, 0, 0, 'l'], alpha: [29.6, 1.82, 0, 1.82, 2.2, 5], kairos: [18, 1.35, 0, 1.35, 1.5, 4], 'proton-k': [57, 4.15, 0, 4.1, 4.1, 12, 0, 0, 'w'], proton: [57, 4.15, 0, 4.1, 4.1, 12, 0, 0, 'w'], 'proton-m': [58.2, 4.15, 0, 4.1, 4.35, 15, 0, 0, 'w'],
  pslv: [44, 2.8, 22, 2.8, 3.2, 8.3, 1, 12], 'hanbit-nano': [21.8, 1.4, 0, 1.4, 1.4, 3.4], 'hanbit-tlv': [16.3, 1.4, 0, 1.4, 1.4, 3], 'shavit-2': [20, 1.35, 0, 1.35, 1.6, 3.2], 'eris-1': [25, 2, 16, 1.5, 1.5, 4], 'hyperbola-1': [24, 1.4, 0, 1.4, 1.65, 5], safir: [22, 1.25, 0, 1.25, 1.25, 2.6], simorgh: [27, 2.4, 17, 1.5, 1.6, 4], 'qaem-100': [15.5, 1.5, 0, 1.5, 1.2, 3], sslv: [34, 2, 0, 2, 2.5, 7],
  'chollima-1': [38, 3, 0, 3, 3.6, 9], sr75: [12, .75, 0, .75, .75, 2, 0, 0, 'f'], 'delta-ii': [38.9, 2.44, 0, 2.44, 3, 8.9, 1.02, 13], 'delta-iii': [35, 2.44, 21, 4, 4, 10.8, 1.17, 14.7], 'delta-iv': [62.5, 5.1, 0, 5.1, 5.1, 14, 1.55, 15.2], 'delta-iv-heavy': [71.6, 5.1, 0, 5.1, 5.1, 19, 5.1, 46],
  'mir-3-stage': [24, 2, 0, 2, 2, 5], 'miura-1': [12.7, .7, 0, .7, .7, 1.8, 0, 0, 'f'], qased: [18.8, 1.25, 0, 1.25, 1, 2.6, 0, 0, 'f'], 'antares-110': [40.5, 3.9, 0, 3.9, 3.9, 9.9], 'antares-120': [40.5, 3.9, 0, 3.9, 3.9, 9.9], 'antares-130': [41.9, 3.9, 0, 3.9, 3.9, 9.9], 'antares-230': [42.5, 3.9, 0, 3.9, 3.9, 9.9], 'terran-1': [33.5, 2.3, 0, 2.3, 3, 6.8], rs1: [27, 1.9, 0, 1.9, 2.1, 5.5], launcherone: [21.3, 1.8, 12.5, 1.5, 1.5, 3.6, 0, 0, 'f'],
  'black-brant-ix': [17, .44, 0, .44, .44, 2.4, 0, 0, 'f'], 'astra-rocket-3': [11.6, 1.3, 0, 1.3, 1.3, 2.4], 'hapith-i': [10.2, .7, 0, .7, .7, 1.8, 0, 0, 'f'], 'momo-v1': [10.1, .5, 0, .5, .5, 1.9, 0, 0, 'f'], 'momo-v0': [9.9, .5, 0, .5, .5, 1.9, 0, 0, 'f'], 'rokot-briz-km': [29, 2.5, 0, 2.5, 2.6, 6.5], sarge: [11, .5, 0, .5, .5, 2, 0, 0, 'f'], 'os-m1': [19, 1.4, 0, 1.2, 1.2, 3.2], 'kslv-2-tlv': [25.8, 2.6, 0, 2.6, 2.6, 5], 'ss-520': [9.5, .52, 0, .52, .52, 2, 0, 0, 'f'],
  'zenit-2': [57, 3.9, 0, 3.9, 3.9, 11], zenit: [59.6, 3.9, 0, 3.9, 4.15, 11.4], 'zenit-3': [59.6, 3.9, 0, 3.9, 4.1, 11], kaituozhe: [25, 1.7, 0, 1.7, 1.7, 5], 'kaituozhe-1': [13.6, 1.4, 0, 1.4, 1.4, 3], unha: [30, 2.4, 15.7, 1.5, 1.3, 3.6, 0, 0, 'f'], 'unha-3': [30, 2.4, 15.7, 1.5, 1.3, 3.6, 0, 0, 'f'], spark: [17, 1.32, 0, 1.32, 1.3, 3, 0, 0, 'f'], dnepr: [34.3, 3, 0, 3, 3, 6], strela: [29, 2.5, 0, 2.5, 2.5, 5.5], 'naro-1': [33, 2.9, 26, 2, 2, 5.5],
  'kosmos-3m': [32.4, 2.4, 0, 2.4, 2.4, 6], 'ares-i-x': [99.7, 3.7, 53, 5.5, 5.5, 14, 0, 0, 't'], 'tsiklon-3': [39.3, 3, 0, 3, 2.7, 9.5], 'tsiklon-2': [39.7, 3, 0, 3, 2.7, 9.5], 'm-v': [30.7, 2.5, 0, 2.5, 2.5, 8.9], 'shtil-1': [14.8, 1.8, 0, 1.8, 1.8, 2.6, 0, 0, 'b'], volna: [14.2, 1.8, 0, 1.8, 1.8, 2.6, 0, 0, 'b'], 'start-1': [22.7, 1.8, 9, 1.55, 1.55, 4], 'titan-iv': [62, 3.05, 0, 3.05, 5.1, 20, 3.2, 34], 'titan-ii': [31.4, 3.05, 0, 3.05, 3.05, 6], 'athena-i': [18.9, 2.36, 0, 2.36, 2.36, 5.5],
  nova: [40.2, 3.8, 27.1, 4.2, 4.2, 10], 'epsilon-s': [27.2, 2.5, 0, 2.5, 2.5, 9.2],
  neutron: [43, 7, 0, 5.5, 5.5, 13, 0, 0, 'f'], 'terran-r': [82, 5.5, 0, 5.5, 5.5, 16, 0, 0, 'l'],
};

/** what a rocket looks like: the sizes above, stretched to the height the data gives; without either, a plain one */
export function specOf(id, height, width) {
  const known = SPEC[id], h = height > 6 && height < 160 ? height : 0;
  if (!known) { const H = h || 45, d = width > .2 && width < H / 3 ? width : Math.max(.6, Math.min(5.4, H * .072)); return [H, d, 0, d, d, Math.min(13, H * .24), 0, 0, '']; }
  const k = h && Math.abs(h / known[0] - 1) < .35 ? h / known[0] : 1; return known.map((v, i) => (typeof v === 'number' && [0, 2, 5, 7].includes(i) ? v * k : v));
}
export const isKnown = id => id in SPEC;

// half the outline, from the foot up, as [height, distance from the middle]
function profile([H, d, z2, d2, fd, fl, , , x = '']) {
  const r = d / 2, r2 = (z2 ? d2 : d) / 2, rf = fd / 2, top = H - (x.includes('t') ? H * .11 : 0), f0 = top - fl, P = [[0, r * .96], [r * .3, r]];
  if (x.includes('w')) P.splice(0, 2, [0, r * .9], [.8, r * 1.78], [H * .345, r * 1.78], [H * .37, r]);
  if (z2) P.push([z2 - Math.abs(r - r2) * 1.2, r], [z2, r2]);
  const q = Math.max(.25, Math.abs(rf - r2) * 1.5); P.push([Math.max(z2 + .3, f0 - q), r2], [f0, rf]);
  const nose = Math.min(fl * .72, fd * (x.includes('b') ? .6 : 1.35)), n0 = top - nose; P.push([n0, rf]);
  for (let i = 1; i <= 9; i++) { const t = i / 9; P.push([n0 + nose * t, rf * (x.includes('b') ? Math.sqrt(Math.max(0, 1 - t * t)) : (1 - t ** 1.9) * .98 + .02 * (1 - t))]); }
  if (x.includes('t')) { const l = H - top; P.splice(-2, 2, [top - .4, d * .13], [top + l * .2, d * .1], [top + l * .25, d * .16], [top + l * .7, d * .16], [H, .02]); }
  return P;
}
const booster = (w, h, cone) => { const r = w / 2; return cone ? [[0, r], [h * .3, r * .86], [h * .82, r * .36], [h, r * .12]] : [[0, r * .92], [r * .3, r], [h - w * 1.25, r], [h - w * .7, r * .8], [h - w * .25, r * .42], [h, r * .06]]; };

/** half of the whole picture's width, in metres */
export function halfWidth(s) { const [H, d, , d2, fd, , bw, , x = ''] = s, core = Math.max(d, d2, fd) / 2 * (x.includes('w') ? 1.78 * d / Math.max(d, d2, fd) : 1); return Math.max(core, d / 2 + (bw ? bw * 1.04 : 0), x.includes('f') ? d / 2 + Math.max(.5, d * .55) : 0, x.includes('l') ? d / 2 + d * .32 : 0, H * .02); }
/** the size of the picture, as in SIZE */
export function sizeOfSpec(s) { const pad = s[0] * .033, w = halfWidth(s) * 2 + pad * 2; return [w, s[0] * 1.012 + pad * 2, pad, 1]; }

/** paints the outline like the drawn ones: a near-black body, a thin light edge, a little glow outside it */
export function paint(spec, px = 1100) {
  const [w, h, pad] = sizeOfSpec(spec), [H, d, , , , , bw, bh, x = ''] = spec, q = px / h, W = Math.max(24, Math.round(w * q)), cv = document.createElement('canvas'), c = cv.getContext('2d'); cv.width = W; cv.height = px;
  const X = v => W / 2 + v * q, Y = z => px - (pad + H * .012 + z) * q, p = new Path2D(), poly = pts => { pts.forEach(([a, b], i) => (i ? p.lineTo(X(a), Y(b)) : p.moveTo(X(a), Y(b)))); p.closePath(); }, turned = (P, cx = 0, z0 = 0) => poly([...P.map(([z, r]) => [cx + r, z + z0]), ...P.slice().reverse().map(([z, r]) => [cx - r, z + z0])]);
  turned(profile(spec)); const bell = (cx, r) => poly([[cx - r * .3, .05], [cx + r * .3, .05], [cx + r * .5, -H * .012], [cx - r * .5, -H * .012]]); bell(0, d / 2);
  if (bw) for (const s of [-1, 1]) { const cx = s * (d / 2 + bw * .54); turned(booster(bw, bh, x.includes('c')), cx); bell(cx, bw / 2); for (const z of [bh * .12, bh * (x.includes('c') ? .9 : .78)]) poly([[s * d * .45, z], [cx, z], [cx, z + .25], [s * d * .45, z + .25]]); }
  if (x.includes('f')) { const f = Math.max(.5, d * .55), l = Math.max(1.2, d * 1.4); for (const s of [-1, 1]) poly([[s * d * .45, 0], [s * (d / 2 + f), 0], [s * (d / 2 + f), l * .35], [s * d * .45, l]]); }
  if (x.includes('l')) for (const s of [-1, 1]) { poly([[s * d * .46, .2], [s * d * .68, .2], [s * d * .6, H * .13], [s * d * .46, H * .16]]); const z = H * .58; poly([[s * d * .46, z], [s * d * .8, z], [s * d * .8, z + d * .3], [s * d * .46, z + d * .3]]); }
  c.lineJoin = 'round'; const e = px * .004;
  c.save(); c.shadowColor = 'rgba(255,255,251,.55)'; c.shadowBlur = e * 2.6; c.fillStyle = '#0f1112'; c.fill(p); c.restore(); c.fillStyle = '#0f1112'; c.fill(p);
  c.save(); c.clip(p); for (const [l, a] of [[e * 1.9, .07], [e * 1.05, .12], [e * .5, .2]]) { c.strokeStyle = `rgba(255,255,251,${a})`; c.lineWidth = l; c.stroke(p); } c.restore();
  return cv;
}
