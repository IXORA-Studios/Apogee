// Your wing: what you keep, set out in a hall of its own. It stands in the Makers hall's scene, so nothing had to be built for it.
// Nights first, then rockets, stations, missions and makers; what you have none of is left out. Past two dozen of a kind they
// are grouped the way the other halls group them. Pure: hand it the library and the book, get the hall back.
import { shortRocket } from '../../launch/ics.mjs';
import { silhouetteOf, sizeOf } from '../../silhouettes/index.js';
import { P } from '../links.js';

const MANY = 24, KINDS = [['vehicle', 'Rockets', 0], ['station', 'Stations', 1], ['mission', 'Missions', 2], ['company', 'Makers', 3]];
/** how high a plate hangs, its size there, and how wide it is (20 m at size 1) */
export const PLATE = { z: 30, s: 1.7, k: '~' };
/** a plate's name among the silhouettes: which night, and whether it is lit */
export const plateKey = n => `${PLATE.k}${n.there ? 1 : 0}${n.status === 'Failure' ? 'x' : ''}${Date.parse(n.net).toString(36)}:${n.id}`;
export const nightOfKey = k => k.slice(k.indexOf(':') + 1);

// how large a thing stands here, compared with its own hall: nothing taller than 57 m or wider than 50 m
const fit = (c, hang) => { const w = c.map(o => { const [a, b, p] = sizeOf(o.k); return [(a - 2 * p) * o.s, (b - 2 * p) * o.s]; }), wide = Math.max(...w.map(x => x[0])), tall = Math.max(...w.map(x => x[1])), q = Math.min(hang ? 1 : .84, 57 / tall, 50 / wide); return c.map(o => ({ ...o, s: o.s * q, x: 0 })); };
const tall = c => Math.max(0, ...c.map(o => { const [, h, p, foot] = sizeOf(o.k); return foot ? (h - 2 * p) * o.s : 0; }));
const fmt = (ms, o, tz) => new Date(ms).toLocaleString('en-GB', { ...o, ...(tz ? { timeZone: tz } : {}) });
const HALF = ['January to June', 'July to December'];

/** nights in stops: all in one while they are few, then by year, then by half-year */
function shelves(l, tz) {
  if (l.length <= MANY) return [['Nights', l]]; const y = n => fmt(Date.parse(n.net), { year: 'numeric' }, tz), g = new Map(); for (const n of l) { const k = y(n); if (!g.has(k)) g.set(k, []); g.get(k).push(n); }
  return [...g].flatMap(([k, v]) => { if (v.length <= MANY * 1.5) return [[`Nights, ${k}`, v]]; const h = [[], []]; for (const n of v) h[Number(fmt(Date.parse(n.net), { month: 'numeric' }, tz)) > 6 ? 1 : 0].push(n); return [1, 0].filter(i => h[i].length).map(i => [`${HALF[i]} ${k}`, h[i]]); });
}
const RESULT = { Success: 'To plan', Failure: 'Lost', 'Partial Failure': 'Not quite to plan', 'In Flight': 'In flight now' };
function words(n, d) {
  const t = Date.parse(n.net), rocket = P.vehicle(n), maker = P.company(n), place = (n.site || '').split(',')[0], name = nameOf(n), what = said(n) && !name.endsWith(n.mission) ? n.mission : shortRocket(n.rocket) !== name ? shortRocket(n.rocket) : '';
  const facts = [['Liftoff', fmt(t, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, d.timeZone)], ['Date', fmt(t, { day: 'numeric', month: 'short', year: 'numeric' }, d.timeZone)], ['Went', RESULT[n.status] || n.status]];
  return { line: n.there ? what : 'You followed it, and Apogee wasn’t open. Were you there?', seam: n.status === 'In Flight' ? 'live' : '', facts: n.there ? facts : [], lit: [''], night: n.id, there: n.there,
    text: n.lat == null ? 'Nobody wrote down where it flew from, so this plate has no sky.' : `The sky over ${place || 'the pad'} at liftoff. ${n.status === 'Failure' ? 'The line is the way the rocket went, and where it was lost.' : 'The line is the way the rocket went, from overhead down to where it left the sky.'}`, key: d.hasLaunch?.(n.id) ? { label: 'See the launch', launch: n.id } : null,
    rows: [...(n.there ? [] : facts.map(([a, b]) => [a, b, ''])), ...(what && !n.there ? [['Flight', what, '']] : []), ...(n.rocket ? [['Rocket', shortRocket(n.rocket), d.at[rocket] ? rocket : '']] : []), ...(n.provider ? [['Flown by', n.provider, d.at[maker] ? maker : '']] : []), ...(n.pad ? [['From', [n.pad.replace(/^Space Launch Complex /, 'SLC-').replace(/^Launch Complex /, 'LC-').replace(/^Orbital Launch Pad/, 'Pad'), place].filter(Boolean).join(', '), '']] : [])] };
}
// Starship's flights are known by their number, other launches by their rocket
const said = n => !!n.mission && !/unknown|undisclosed|tbd/i.test(n.mission);
const nameOf = n => (/^flight \d+$/i.test(n.mission || '') ? `${shortRocket(n.rocket).split(' ')[0]}, ${n.mission}` : shortRocket(n.rocket) || (said(n) && n.mission) || n.name.split('|')[0].trim() || 'A launch');

/**
 * @param {{ halls: any[], words: Record<string, any>, at: Record<string, number[]> }} lib the four halls @param {{ fav: Record<string, any>, nights: Record<string, any> }} book
 * @param {{ timeZone?: string, hasLaunch?: (id: string) => boolean }} d
 * @returns {{ hall: any, words: Record<string, any>, at: Record<string, number[]> }} at: where each thing stands in the wing (stop, place in it)
 */
export function wing(lib, book, d = {}) {
  const out = {}, stops = [], nights = Object.values(book.nights).filter(n => !n.off).sort((a, b) => Date.parse(b.net) - Date.parse(a.net)), add = (name, m, z) => stops.push({ id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, m, z });
  if (nights.length) for (const [name, l] of shelves(nights, d.timeZone)) add(name, l.map(n => { const path = 'night/' + n.id; out[path] = words(n, { ...d, at: lib.at }); return { path, n: nameOf(n), h: 32, c: [{ k: plateKey(n), s: PLATE.s, x: 0 }], night: n.id }; }), PLATE.z);
  const kept = Object.entries(book.fav).sort((a, b) => b[1].at - a[1].at);
  for (const [kind, name, h] of KINDS) {
    const l = []; for (const [path, f] of kept) { if (!path.startsWith(kind + '/')) continue; const q = lib.at[f.look] || lib.at[path];
      if (!q) { if (kind !== 'vehicle') continue; const c = [{ k: silhouetteOf(path.split('/')[1]), s: 1, x: 0 }]; out[path] = { line: '', seam: '', facts: [], text: 'The launch data doesn’t list it any more.', key: null, rows: [], lit: [''] }; l.push([null, { path, page: path, n: f.n, c: fit(c, false) }]); continue; }   // gone from the data: it stays in the wing under the name it had
      const s = lib.halls[q[0]].stops[q[1]], m = s.m[q[2]]; if (l.some(x => x[1].path === m.path)) continue; l.push([s, { ...m, c: kind === 'company' ? m.c : fit(m.c, !!h && !m.stand) }]); }
    if (!l.length) continue; for (const x of l) x[1].h = tall(x[1].c);
    const g = new Map(); if (l.length > MANY) { for (const [s, m] of l) { const k = s ? s.name : 'Others'; if (!g.has(k)) g.set(k, []); g.get(k).push(m); } } else g.set(name, l.map(x => x[1]));
    for (const [k, v] of g) { const hangs = v.filter(m => m.h === 0); add(k, [...v.filter(m => m.h > 0), ...hangs], hangs.length ? 34 : 0); }
  }
  const empty = !stops.length; if (empty) { out['night/none'] = { line: 'Keep a rocket, a station, a mission or a maker, and it stands in this light.', seam: '', facts: [], text: '', key: null, rows: [], lit: [], none: true }; add('Empty', [{ path: 'night/none', n: 'Nothing stands here yet', h: 0, c: [] }], 0); }
  const at = {}; stops.forEach((s, b) => s.m.forEach((m, c) => { at[m.path] = [b, c]; })); for (const [path, f] of kept) if (at[f.look]) at[path] = at[f.look];
  return { hall: { id: 'wing', name: 'Your wing', scene: 'makers', x: 27, r: 16.5, wing: true, empty, stops: stops.map(s => ({ ...s, top: Math.max(40, ...s.m.map(m => m.h)), x: 27, r: 16.5, back: 150, near: 28, big: 0 })) }, words: out, at };
}
