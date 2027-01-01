// A night's plate: the real sky over the pad at the moment of liftoff, and the way the rocket went through it.
//
// FIXED FORMAT. The sky is also the plate's code: a reader finds the real stars in a picture of it and works out the place, the
// minute and the launch (Project notes, "sky-as-code"). So these never change, or old pictures can't be read any more: overhead
// in the middle, horizon at the edge, height above it evenly spaced, north up and east to the right; which stars are drawn
// (LIMIT); Venus, Mars, Jupiter and Saturn as rings; the Sun and the Moon with its phase. Colours may change, places may not.
import { sunAt, moonAt, planetAt, gmst } from '../sky/ephem.js';

const D = Math.PI / 180, C = 512, R = 424;
/** the faintest stars drawn: by day, at dusk, at night */
export const LIMIT = [2.6, 3.6, 5.1];
const PLANETS = ['venus', 'jupiter', 'mars', 'saturn'];
const len = v => Math.hypot(v[0], v[1], v[2]), mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t)), cl = x => (x < 0 ? 0 : x > 1 ? 1 : x);

/** the stars in public/stars.bin: right ascension and declination in degrees, magnitude */
export function unpackStars(buf) { const v = new DataView(buf), out = []; for (let i = 0; i + 6 <= v.byteLength; i += 6) { const m = v.getUint8(i + 4) / 25 - 2; if (m < LIMIT[2]) { const a = v.getInt16(i, true) / 32767 * 180 * D, d = v.getInt16(i + 2, true) / 32767 * 90 * D; out.push([Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d), m]); } } return out.sort((a, b) => a[3] - b[3]); }
let asked = null;
export const loadStars = () => (asked ||= fetch('stars.bin').then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))))).then(unpackStars).catch(e => { asked = null; throw e; }));

/** where a direction in space stands over a place: [height, compass direction] in degrees */
function looker(lat, lon, ms) { const L = (gmst(ms) + lon) * D, f = lat * D; return v => { const q = len(v), x = v[0] / q, y = v[1] / q, z = v[2] / q, h = x * Math.cos(L) + y * Math.sin(L), e = -x * Math.sin(L) + y * Math.cos(L); return [Math.asin(Math.max(-1, Math.min(1, Math.sin(f) * z + Math.cos(f) * h))) / D, (Math.atan2(e, Math.cos(f) * z - Math.sin(f) * h) / D + 360) % 360]; }; }
/** a place in the sky → a place on the plate (1024 wide) */
export const onPlate = (height, dir) => { const r = (90 - height) / 90 * R; return [C + r * Math.sin(dir * D), C - r * Math.cos(dir * D)]; };

/** the sky over a place at a moment. Pure */
export function skyOver(lat, lon, ms, stars) {
  const at = looker(lat, lon, ms), s = sunAt(ms), m = moonAt(ms), sun = at(s), moon = at(m), phase = (1 - (s[0] * m[0] + s[1] * m[1] + s[2] * m[2]) / len(s) / len(m)) / 2, day = cl((sun[0] + 2) / 10), dusk = cl((sun[0] + 18) / 18) * (1 - day), kind = day > .5 ? 0 : dusk > .4 ? 1 : 2;
  return { sun, moon, phase, day, dusk, kind, stars: stars.filter(q => q[3] < LIMIT[kind]).map(q => [...at(q), q[3]]).filter(q => q[0] > 0), planets: PLANETS.map(p => [p, ...at(planetAt(p, ms))]).filter(p => p[1] > 0) };
}
/** who stood in the sky, for the words: "Moon, Jupiter" */
export function guests(k) { const n = k.planets.map(p => p[0][0].toUpperCase() + p[0].slice(1)); if (k.moon[0] > 0 && k.phase > .02) n.unshift(k.phase > .97 ? 'Full Moon' : 'Moon'); if (k.sun[0] > -1) n.unshift('Sun'); return n; }

let count = 0;
/**
 * The plate as a drawing, 1024 wide. lit: you were there. Unlit it is the same sky, cut into the plate without colour.
 * Its parts have classes, so that the launch page can let them arrive one after the other: pk sky, ps stars, pb Sun, Moon and planets, pl the line, pc the cut, pg the green ring.
 * @param {{ net: string, lat: number | null, lon: number | null, az: number | null, status: string }} n @param {{ dark?: boolean, lit?: boolean, stars?: number[][] }} o
 */
export function plateSvg(n, { dark = false, lit = true, stars = [] } = {}) {
  const u = 'p' + (++count).toString(36), dk = dark, k = n.lat == null || n.lon == null ? null : skyOver(n.lat, n.lon, Date.parse(n.net), stars), ok = n.status !== 'Failure', day = k ? k.day : 0;
  const cut = dk ? '#9aa2a3' : '#8f8b81', ink = lit ? (day > .5 ? '#1d2021' : '#fff') : cut, ground = lit ? `rgb(${mix([19, 23, 25], [233, 230, 222], k ? day : 1)})` : dk ? '#3a4042' : '#dedad1', f = x => x.toFixed(1), dot = (x, y, r, more) => `<circle cx="${f(x)}" cy="${f(y)}" r="${r}" ${more}/>`;
  const defs = `<linearGradient id="${u}r" x1=".15" y1=".08" x2=".85" y2=".95"><stop offset="0" stop-color="${dk ? '#8b9294' : '#fff'}"/><stop offset=".55" stop-color="${dk ? '#4b5254' : '#e6e2d9'}"/><stop offset="1" stop-color="${dk ? '#2b3032' : '#b9b4a9'}"/></linearGradient><linearGradient id="${u}i" x1=".15" y1=".08" x2=".85" y2=".95"><stop offset="0" stop-opacity=".62"/><stop offset=".5" stop-opacity=".12"/><stop offset="1" stop-color="#fff" stop-opacity="${dk ? .35 : .95}"/></linearGradient><linearGradient id="${u}p" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c9b8ee"/><stop offset=".5" stop-color="#a9ecd0"/><stop offset="1" stop-color="#f4cda2"/></linearGradient><radialGradient id="${u}v" cx=".35" cy=".3" r=".9"><stop offset="0" stop-color="#fff" stop-opacity="${.1 + .3 * day}"/><stop offset="1" stop-opacity=".16"/></radialGradient><clipPath id="${u}c"><circle cx="${C}" cy="${C}" r="${R}"/></clipPath>`;
  let glow = '', sky = '', st = '', body = '', line = '', notch = '';
  for (const h of [30, 60]) sky += dot(C, C, f((90 - h) / 90 * R), `fill="none" stroke="${ink}" stroke-opacity=".13" stroke-width="1.5"`);
  if (k) {
    if (lit && k.dusk > 0) { const [x, y] = onPlate(0, k.sun[1]); glow = `<radialGradient id="${u}g" gradientUnits="userSpaceOnUse" cx="${f(x)}" cy="${f(y)}" r="760"><stop offset="0" stop-color="#f3c79a" stop-opacity="${(.85 * k.dusk).toFixed(3)}"/><stop offset=".35" stop-color="#9c9bb5" stop-opacity="${(.5 * k.dusk).toFixed(3)}"/><stop offset="1" stop-color="#3d4a5c" stop-opacity="0"/></radialGradient>`; }
    for (const [h, a, m] of k.stars) { const [x, y] = onPlate(h, a); st += dot(x, y, Math.max(1.5, 6.6 - 1.15 * m).toFixed(1), `fill="${ink}" opacity="${(day > .5 ? .72 : cl(1.15 - .13 * m)).toFixed(2)}"`); }
    for (const [, h, a] of k.planets) { const [x, y] = onPlate(h, a); body += dot(x, y, 9, `fill="none" stroke="${ink}" stroke-opacity=".75" stroke-width="2.5"`) + dot(x, y, 3.4, `fill="${ink}"`); }
    // the Moon first: both discs are far larger than life, so near the Sun it would seem to take a bite out of it
    if (k.moon[0] > 0) { const [x, y] = onPlate(...k.moon), r = 25, s = Math.sin((k.sun[1] - k.moon[1]) * D) > 0 ? 1 : -1, q = (1 - 2 * k.phase) * r, bright = lit ? (day > .5 ? '#fff' : '#f4f1ea') : dk ? '#70787a' : '#f6f4ee', shade = lit ? (day > .5 ? '#cfcbc2' : '#2c3235') : dk ? '#2f3436' : '#c6c2b8';
      body += dot(x, y, r, `fill="${shade}"`) + `<path d="M${f(x)} ${f(y - r)}A${r} ${r} 0 0 ${s > 0 ? 1 : 0} ${f(x)} ${f(y + r)}A${f(Math.abs(q))} ${r} 0 0 ${(q > 0) === (s > 0) ? 0 : 1} ${f(x)} ${f(y - r)}Z" fill="${bright}"/>`; }
    if (k.sun[0] > -1) { const [x, y] = onPlate(Math.max(0, k.sun[0]), k.sun[1]); body += dot(x, y, 62, `fill="${lit ? '#f6c98d' : cut}" opacity=".25"`) + dot(x, y, 30, `fill="${lit ? '#fffaf0' : dk ? '#70787a' : '#f6f4ee'}" stroke="${lit ? '#c98d4b' : cut}" stroke-width="2.5"`); }
  }
  // straight up, which is the middle, then down the sky to where it went over the horizon; a lost flight stops on the way
  if (n.az != null) {
    const end = ok ? 1 : .42, p = []; for (let i = 0; i <= 40; i++) { const t = i / 40 * end; p.push(onPlate(90 * (1 - t), n.az + 14 * (1 - t) * t).map(f).join(',')); }
    line = `<polyline class="pl" pathLength="1" points="${p.join(' ')}" fill="none" stroke="${ink}" stroke-width="6" stroke-linecap="round"/>`;
    if (!ok) for (let i = 1; i < 4; i++) line += dot(...onPlate(90 * (1 - .42 - .045 * i), n.az + 6 + i * (i % 2 ? 5 : -4)), 5 - i, `fill="${ink}"`);
    else { const s = Math.sin(n.az * D), c = -Math.cos(n.az * D); notch = `<g class="pc"><path d="M${f(C + s * 420)} ${f(C + c * 420)}L${f(C + s * 504)} ${f(C + c * 504)}" stroke="#131718" stroke-width="20"/><path d="M${f(C + s * 430 + 3 * c)} ${f(C + c * 430 - 3 * s)}L${f(C + s * 498)} ${f(C + c * 498)}" stroke="#fff" stroke-opacity=".9" stroke-width="5"/></g>`; }
  }
  let tk = ''; for (let a = 0; a < 360; a += 5) { const L = a % 90 === 0 ? 34 : a % 30 === 0 ? 24 : 13, s = Math.sin(a * D), c = -Math.cos(a * D); tk += `M${f(C + s * 484)} ${f(C + c * 484)}L${f(C + s * (484 - L))} ${f(C + c * (484 - L))}`; }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024"><defs>${defs}${glow}</defs><circle cx="${C}" cy="${C}" r="500" fill="url(#${u}r)"/><circle cx="${C}" cy="${C}" r="497" fill="none" stroke="#fff" stroke-opacity="${dk ? .25 : .9}" stroke-width="4"/>`
    + `<circle cx="${C}" cy="${C}" r="${R}" fill="${ground}"/>${glow ? `<circle class="pk" cx="${C}" cy="${C}" r="${R}" fill="url(#${u}g)"/>` : ''}<circle cx="${C}" cy="${C}" r="${R}" fill="url(#${u}v)"/><g clip-path="url(#${u}c)">${sky}<g class="ps">${st}</g><g class="pb">${body}</g>${line}${dot(C, C, 9, `fill="${ink}"`)}</g>`
    + `<path d="${tk}" stroke="${dk ? '#0c0e0f' : '#57544c'}" stroke-width="3" stroke-opacity=".8"/><path d="${tk}" transform="translate(2.5 2.5)" stroke="#fff" stroke-width="1.6" stroke-opacity="${dk ? .22 : .95}"/>${notch}<circle cx="${C}" cy="${C}" r="${R + 3}" fill="none" stroke="url(#${u}i)" stroke-width="10"/><circle cx="${C}" cy="${C}" r="${R + 10}" fill="none" stroke="url(#${u}p)" stroke-width="3" stroke-opacity=".9"/><circle class="pg" cx="${C}" cy="${C}" r="${R + 4}" pathLength="1" fill="none" stroke="#6ff0ae" stroke-width="12" opacity="0"/></svg>`;
}

/** the plate as a picture for the halls */
export async function platePicture(n, o) { const i = new Image(); i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(plateSvg(n, { ...o, stars: await loadStars() })); await i.decode(); return i; }
