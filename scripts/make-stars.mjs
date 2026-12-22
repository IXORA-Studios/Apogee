// Builds public/stars.bin: every star the naked eye can see (magnitude 6 and brighter), for the sky behind the globe.
// Run by hand, once: node scripts/make-stars.mjs <stars.6.json from the d3-celestial package>
// Source: XHIP, an extended Hipparcos compilation (Anderson & Francis 2012, VizieR V/137D), as packed in d3-celestial
// (Olaf Frohn, BSD-3-Clause). Turned from the year 2000 to 2027, the frame the Sun and Moon are worked out in.
// Six bytes a star, brightest first: right ascension and declination (int16, 180 and 90 degrees full scale), magnitude
// (uint8, from -2, 0.04 a step), colour B-V (uint8, from -0.4, 0.01 a step).
import { readFileSync, writeFileSync } from 'node:fs';
const D = Math.PI / 180, T = .27, as = D / 3600;
const ze = (2306.2181 * T + .30188 * T * T) * as, z = (2306.2181 * T + 1.09468 * T * T) * as, th = (2004.3109 * T - .42665 * T * T) * as;   // Meeus ch. 21
const rows = JSON.parse(readFileSync(process.argv[2])).features.map(f => {
  const [ra, de] = f.geometry.coordinates.map(x => x * D), a = Math.cos(de) * Math.sin(ra + ze), b = Math.cos(th) * Math.cos(de) * Math.cos(ra + ze) - Math.sin(th) * Math.sin(de), c = Math.sin(th) * Math.cos(de) * Math.cos(ra + ze) + Math.cos(th) * Math.sin(de);
  let r = (Math.atan2(a, b) + z) / D; r = ((r + 540) % 360) - 180; return [r, Math.asin(Math.max(-1, Math.min(1, c))) / D, f.properties.mag, Number(f.properties.bv) || .6];
}).sort((p, q) => p[2] - q[2]);
const o = Buffer.alloc(rows.length * 6), b8 = x => Math.max(0, Math.min(255, Math.round(x)));
rows.forEach(([r, d, m, c], i) => { o.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(r / 180 * 32767))), i * 6); o.writeInt16LE(Math.round(d / 90 * 32767), i * 6 + 2); o[i * 6 + 4] = b8((m + 2) / .04); o[i * 6 + 5] = b8((c + .4) / .01); });
writeFileSync(new URL('../public/stars.bin', import.meta.url), o); console.log(rows.length + ' stars, ' + o.length + ' bytes');
