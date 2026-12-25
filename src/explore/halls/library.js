// The whole library, set out in the four halls: every rocket, station, mission and maker the app knows, in stops. A new entry
// in the data or the catalogue gets its place by itself. Pure: hand it the data, get the halls back.
import { hallStops } from '../hall.js';
import { stationStops, missionStops, makerStops, makerDetails, stationDetails, missionDetails, rocketsOfMaker, ownerOfRocket } from '../halls.js';
import { rocketDetails } from '../details.js';
import { slug, companyIdOf } from '../links.js';
import { orderFamilies, familyOfRocket } from '../families.mjs';
import { KNOWN } from './places.js';
import { SIZE, specOf, sizeOfSpec, isKnown } from './outlines.js';

/** what never changes about each hall. x, r: where the island stands, and how wide it is; z: how high something hangs that doesn't stand */
export const META = [
  { id: 'rockets', name: 'Rockets', x: 22, r: 10, z: 0, tall: 1 }, { id: 'stations', name: 'Stations', x: 23, r: 9, z: 38 },
  { id: 'missions', name: 'Missions', x: 17, r: 9.5, z: 42, deep: 1 }, { id: 'makers', name: 'Makers', x: 27, r: 16.5, z: 0 }];

// ---- outlines: rockets that aren't drawn are made from their sizes ("#" and the id); a few have a drawing of their own
const DRAWN = { 'falcon-1': 'falcon1', 'falcon-9': 'falcon9', 'falcon-heavy': 'heavy', starship: 'starship', 'new-glenn': 'newglenn', vulcan: 'vulcan', 'long-march-5': 'lm5', electron: 'electron', 'atlas-v': 'atlas', sls: 'sls', 'long-march-2c': 'lm2c', 'long-march-4b': 'lm4b', lvm3: 'lvm3', h3: 'h322', epsilon: 'epsilon', 'ariane-6': 'ariane',
  'space-shuttle': 'shuttle', 'starship-prototypes': 'shipproto', spaceshiptwo: 'shiptwo', pegasus: 'pegasus', 'new-shepard': 'shepard', 'orion-abort-test-booster': 'orionabort', 'gaganyaan-abort-test-booster': 'gaganabort', 'chang-e': 'ascender' };
const made = new Map();
const outlineOf = (id, h, d) => { if (DRAWN[id]) return DRAWN[id]; const k = '#' + id; if (!made.has(k) || made.get(k).h !== h) { const s = specOf(id, h, d); made.set(k, { h, spec: s, size: sizeOfSpec(s) }); } return k; };
/** width, height, empty edge, foot of any outline */
export const sizeOf = k => (k[0] === '#' ? made.get(k).size : SIZE[k]);
export const specFor = k => made.get(k)?.spec;
const tallOf = c => Math.max(...c.map(o => { const [, h, p, foot] = sizeOf(o.k); return foot ? (h - 2 * p) * o.s : 0; }));

// stations and missions: outline, and how much larger than life it hangs there. Things so different in size (a tyre, a mast of
// ten metres, wings of thirty) could not share a hall at one scale; the facts beside them say how large they are
const CRAFT = { 'haven-2': ['haven2', 1.1, 1], 'orbital-reef': ['orbitalreef', 1.25, 1], 'tiangong-1': ['tiangong1', 1.5], 'tiangong-2': ['tiangong1', 1.5],
  artemis: ['orion', 2.2], starlink: ['starlink', 1.6], kuiper: ['kuiper', 2.6, 1], oneweb: ['oneweb', 6, 1], 'europa-clipper': ['clipper', 1.75], lucy: ['lucy', 2.9], 'osiris-apex': ['osiris', 4.6], mro: ['mro', 3.1], 'mars-odyssey': ['odyssey', 2.9], swift: ['swift', 3.6], nustar: ['nustar', 2.4],
  parker: ['parker', 5], soho: ['soho', 3.5], sdo: ['sdo', 4.6], ace: ['ace', 4.2], ibex: ['ibex', 19], imap: ['imap', 7], tracers: ['tracers', 6.4], 'landsat-9': ['landsat', 3.2], 'landsat-8': ['landsat', 3.2], 'grace-fo': ['gracefo', 4.4], 'jason-3': ['jason3', 3.7], 'suomi-npp': ['suomi', 3.5] };
// everything in the Rockets hall is life size, but for the few you couldn't see that way
const BIGGER = { 'chang-e': 5 };
const NEW_CRAFT = ['kuiper', 2.6, 2];   // for an entry nobody has drawn yet; its page says so
const SKETCH = ['', ['Outline', 'Simplified', ''], ['Outline', 'Not drawn yet', '']];

// ---- small helpers for the words
const merge = (own, live) => { const out = live.map(([k, v]) => [k, v]); for (const [k, v] of own) if (v && !out.some(o => o[0] === k)) out.push([k, v]); return out.slice(0, 3); };
const join = (...lists) => { const out = []; for (const r of lists.flat()) if (!out.some(o => o[0] === r[0] && o[1] === r[1])) out.push(r); return out; };
const lit = s => (s === 'go' || s === 'live' || s === 'hold' ? s : ''), rowsOf = l => l.map(r => [r.label, r.value, r.to || '']);
const fmtKm = km => (km >= 1e9 ? (km / 1e9).toFixed(1) + ' bn km' : Math.round(km / 1e6) + ' million km'), times = n => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n.toLocaleString('en')} times`);
// who flies rockets in the archive but has no page of its own: name and country. Anyone new gets a name from the address, and stands under Elsewhere until somebody adds a line here
const OWNER = { 'galactic-energy': 'Galactic Energy|China', expace: 'ExPace|China', 'orienspace-technology': 'OrienSpace|China', 'china-rocket-co-ltd': 'China Rocket|China', 'space-pioneer': 'Space Pioneer|China', 'i-space': 'i-Space|China', onespace: 'OneSpace|China', 'china-national-space-administration': 'CNSA|China', 'isar-aerospace': 'Isar Aerospace|Europe', hyimpulse: 'HyImpulse|Europe', 'payload-aerospace-s-l': 'PLD Space|Europe', 'eurockot-launch-services': 'Eurockot|Europe', 'rkk-energiya': 'RKK Energiya|Russia', 'khrunichev-state-research-and-production-space-center': 'Khrunichev|Russia', 'isc-kosmotras': 'Kosmotras|Russia', 'production-corporation-polyot': 'Polyot|Russia', 'makeyev-rocket-design-bureau': 'Makeyev|Russia', 'skyroot-aerospace': 'Skyroot Aerospace|India', 'space-one': 'Space One|Japan', 'interstellar-technologies': 'Interstellar Technologies|Japan', 'korea-aerospace-research-institute': 'KARI|South Korea', innospace: 'Innospace|South Korea', 'agency-for-defense-development': 'Agency for Defense Development|South Korea', 'virgin-galactic': 'Virgin Galactic|United States', 'virgin-orbit': 'Virgin Orbit|United States', 'astra-space': 'Astra|United States', 'long-wall': 'ABL Space Systems|United States', 'exos-aerospace': 'Exos Aerospace|United States', 'orbital-sciences-corporation': 'Orbital Sciences|United States', 'lockheed-martin': 'Lockheed Martin|United States', 'sandia-national-laboratories': 'Sandia National Laboratories|United States', 'united-space-alliance': 'United Space Alliance|United States', 'united-states-air-force': 'US Air Force|United States', 'sea-launch': 'Sea Launch|United States', 'gilmour-space-technologies': 'Gilmour Space|Australia', 'equatorial-launch-australia': 'Equatorial Launch Australia|Australia', 'israel-aerospace-industries': 'Israel Aerospace Industries|Israel', 'iranian-space-agency': 'Iranian Space Agency|Iran', 'islamic-revolutionary-guard-corps-aerospace-force': 'IRGC Aerospace Force|Iran', 'national-aerospace-development-administration': 'NADA|North Korea', 'korean-committee-of-space-technology': 'Korean Committee of Space Technology|North Korea', tispace: 'TiSPACE|Taiwan', 'stoke-space': 'Stoke Space|United States', maiaspace: 'MaiaSpace|Europe' };
const ownerOf = id => { const [name, country = ''] = (OWNER[id] || String(id).split('-').map(w => w[0].toUpperCase() + w.slice(1)).join(' ')).split('|'); return { id, name, country, extra: true }; };

/** one sentence for a rocket nobody has written about */
function story(m, raw, now) {
  const n = raw?.n || 0, a = raw?.first, b = raw?.last ? new Date(raw.last).getUTCFullYear() : a; if (!n) return `${m.name} hasn’t flown yet.`;
  const busy = b >= new Date(now).getUTCFullYear() - 1, from = a <= 2000 ? 'since 2000' : a === b ? `in ${a}` : busy ? `since ${a}` : `between ${a} and ${b}`;
  return n === 1 ? `${m.name} has flown once, in ${b}.` : a <= 2000 && !busy ? `Since 2000 ${m.name} flew ${times(n)}, the last time in ${b}.` : `${m.name} ${busy ? 'has flown' : 'flew'} ${times(n)} ${from}.`;
}
// the archive starts in 2000: a rocket that is older gets "Since 2000" with its count, not a wrong first year
const factsOf = (m, raw) => (raw && raw.n && raw.first <= 2000 ? [['Since 2000', `${(raw.n || 0).toLocaleString('en')} ${raw.n === 1 ? 'launch' : 'launches'}`], ...m.facts.filter(f => f[0] === 'Height')] : m.facts);

// ---- who stands with whom
const CODES = { USA: 'United States', CHN: 'China', RUS: 'Russia', JPN: 'Japan', IND: 'India', KOR: 'South Korea', PRK: 'North Korea', IRN: 'Iran', ISR: 'Israel', AUS: 'Australia', NZL: 'New Zealand', TWN: 'Taiwan', BRA: 'Brazil', CAN: 'Canada' }, EUROPE = /Europe|France|Italy|Germany|United Kingdom|Spain|Sweden|Norway|Ukraine|^(FRA|ITA|DEU|GBR|ESP|SWE|NOR|UKR|EUR)$/;
const countryOf = c => { const a = String(c || '').split(/ · |, /)[0].trim(); return !a ? 'Elsewhere' : EUROPE.test(a) ? 'Europe' : /Soviet|Russia/.test(a) ? 'Russia' : CODES[a] || (a === a.toUpperCase() && a.length < 4 ? 'Elsewhere' : a); };
const COUNTRIES = ['United States', 'China', 'Europe', 'Russia', 'India', 'Japan', 'South Korea', 'Australia', 'Israel', 'Iran', 'North Korea', 'Taiwan'];
const SUN = new Set(['parker', 'soho', 'sdo', 'ace', 'ibex', 'imap', 'tracers']);
// some groups of the catalogue hold two kinds of things: what drives on Mars stands, what circles it hangs
const missionGroup = (g, m) => (g === 'Mars' ? (/^Orbiting/.test(m.where || '') ? 'Around Mars' : 'On Mars') : g === 'Earth & Sun' ? (SUN.has(m.id) ? 'The Sun' : 'Watching Earth') : g === 'Observatories' ? 'Telescopes' : g);
const MISSIONS = ['Deep space', 'On Mars', 'Around Mars', 'Telescopes', 'Artemis', 'The Sun', 'Watching Earth', 'Constellations'];
const grouped = (items, key, order) => { const g = new Map(); for (const o of items) { const k = key(o); if (!g.has(k)) g.set(k, []); g.get(k).push(o); } const at = k => (order.indexOf(k) < 0 ? 999 : order.indexOf(k)); return [...g].sort((a, b) => at(a[0]) - at(b[0])); };

/**
 * @param {{ families?: any[], launches?: any[], fleet?: any, stations?: any[], missions?: any[], companies?: any[], vehicles?: any[],
 *   now?: number, timeZone?: string, distance?: (key: string) => number | null, has?: (path: string) => boolean }} d
 * @returns {{ halls: any[], words: Record<string, any>, at: Record<string, number[]> }}
 */
export function library(d) {
  const now = d.now ?? Date.now(), launches = d.launches || [], opt = { timeZone: d.timeZone }, has = d.has || (() => true), vehicles = d.vehicles || [], companies = d.companies || [], words = {}, seams = {};
  // rockets the catalogue has and the archive doesn't: they haven't flown yet
  const flown = new Set((d.families || []).flatMap(f => f.members.map(m => m.id))), coming = vehicles.filter(v => (v.status === 'coming' || !flown.size) && !flown.has(v.id)), soon = new Set(coming.filter(v => v.status === 'coming').map(v => v.id)), newer = coming.map(v => ({ id: v.id, name: v.name, co: [v.co], members: [{ id: v.id, name: v.name, n: 0, names: [v.name] }] }));
  // and rockets that are only on the schedule so far. The launch data has the sizes and the name of whoever flies them
  const size = new Map((d.fleet?.configs || []).map(c => [familyOfRocket(c.full || c.name)?.member, c])), flier = new Map(launches.map(l => [familyOfRocket(l.rocket)?.member, l])), names = new Map(launches.map(l => [companyIdOf(l), l.provider]));
  const families = orderFamilies([...(d.families || []), ...newer], launches, now).map(f => ({ ...f, co: f.co.length ? f.co : [companyIdOf(flier.get(f.members[0]?.id) || {})].filter(Boolean), members: f.members.map(m => { if (m.n || DRAWN[m.id]) return m; if (isKnown(m.id)) return { ...m, h: m.h || specOf(m.id)[0] }; const c = size.get(m.id); return c ? { ...m, h: m.h || c.height || undefined, d: c.diameter || undefined } : m; }) })), raw = {}, famOf = {}; for (const f of families) for (const m of f.members) { raw[m.id] = m; famOf[m.id] = f; }
  const named = id => { const o = ownerOf(id); return OWNER[id] || !names.get(id) ? o : { ...o, name: names.get(id) }; }, co = id => companies.find(c => c.id === id) || (id ? named(id) : null), put = (path, t) => { words[path] = t; };

  // ---- rockets: the family that flies next first, families that no longer fly deep in the hall
  const rockets = hallStops(families, launches, now, opt).map(s => ({ id: s.id, name: s.members.length > 1 ? `${s.name} family` : s.name, m: s.members.map(m => {
    const path = 'vehicle/' + m.id, K = KNOWN[path], r = raw[m.id] || m, big = BIGGER[m.id], c = K ? K.c : [{ k: outlineOf(m.id, m.height, r.d), s: big || 1, x: 0 }], x = rocketDetails(r, { ...d, launches, now }), own = ownerOfRocket(famOf[m.id], r, vehicles), maker = own && [['Flown by', co(own).name, 'company/' + own]]; seams[m.id] = m.seam;
    const lost = !flown.size && !soon.has(m.id);   // without the archive nothing is known about its flights
    put(path, { line: lost ? '' : m.line, seam: m.seam, facts: merge(K ? K.f : [], lost ? [] : factsOf(m, raw[m.id])), text: K ? K.t : x.text || (lost ? '' : story(m, raw[m.id], now)), key: x.key && (x.key.label === 'See the next launch' ? { label: x.key.label, launch: x.key.to } : has(path) ? { label: x.key.label, path } : null),
      rows: join(rowsOf(x.rows).map(q => (/ by$/.test(q[0]) && (OWNER[slug(q[1])] || names.has(slug(q[1]))) ? [q[0], co(slug(q[1])).name, 'company/' + slug(q[1])] : q)), K ? K.r : [], x.rows.some(q => /^(Made|Built|Flown) by/.test(q.label)) || (K && K.r.some(q => q[0] === 'Made by')) ? [] : maker || [], big ? [['Shown', `${big} times life size`, '']] : c[0].k[0] === '#' ? [['Outline', isKnown(m.id) || m.height ? 'Drawn from its sizes' : 'Not drawn yet', '']] : []), lit: c.map(() => lit(m.seam)) });
    return { path, n: K ? K.n : m.name, h: tallOf(c), c }; }) }));

  // ---- stations: people first, then what is coming, then the retired ones by country
  const craft = (id, kind, o, text, stand) => { const path = `${kind}/${id}`, K = KNOWN[path], q = CRAFT[id] || NEW_CRAFT, c = K ? K.c : [{ k: q[0], s: q[1], x: 0 }], x = kind === 'station' ? stationDetails(o, d) : missionDetails(o, d), own = K ? K.f.map(([k, v, k2]) => [k, k2 ? (d.distance?.(k2) ? fmtKm(d.distance(k2)) : '') : v]).filter(f => f[1]) : text.facts;
    put(path, { line: text.line, seam: text.seam, facts: own, text: K ? K.t : x.text, key: o.osel ? { label: 'Show it in orbit', osel: o.osel } : has(path) ? { label: o.deep ? 'Show its path' : kind === 'station' && o.status === 'coming' ? 'See its programme' : 'See its story', path } : null, rows: K ? K.r : join(rowsOf(x.rows), q[2] ? [SKETCH[q[2]]] : []), lit: c.map(() => lit(text.seam)) });
    return { path, n: K ? K.n : o.name, h: tallOf(c), c, stand: !!stand }; };
  const S = (d.stations || []), sm = stationStops(S, now).flatMap(s => s.members), stations = grouped(sm, m => { const o = S.find(x => x.id === m.id); return o.status === 'crewed' ? 'Crewed now' : o.status === 'coming' ? 'On the way' : `Retired, ${countryOf(co(o.co)?.country)}`; }, ['Crewed now', 'On the way', 'Retired, Russia', 'Retired, United States', 'Retired, China'])
    .map(([name, ms]) => ({ id: slug(name), name, m: ms.map(m => craft(m.id, 'station', S.find(x => x.id === m.id), m)) }));

  // ---- missions, by where they are
  const M = (d.missions || []), group = {}; const mm = missionStops(M, now).flatMap(s => s.members.map(m => { group[m.id] = missionGroup(s.name, M.find(x => x.id === m.id)); return m; }));
  const missions = grouped(mm, m => group[m.id], MISSIONS).map(([name, ms]) => ({ id: slug(name), name, m: ms.map(m => craft(m.id, 'mission', M.find(x => x.id === m.id), m, name === 'On Mars')) }));

  // ---- makers, by country: each is shown by up to four of its rockets at one scale, or by what else it builds
  const more = [...new Set(families.flatMap(f => f.members.map(m => ownerOfRocket(f, m, vehicles))))].filter(id => id && !companies.some(c => c.id === id)).map(named), all = [...companies, ...more], best = id => rocketsOfMaker(id, families, vehicles).map(o => o.member).sort((a, b) => Date.parse(b.last || 0) - Date.parse(a.last || 0));
  const mk = Object.fromEntries(makerStops(all, families, launches, now, opt).flatMap(s => s.members.map(m => [m.id, m]))), BUILDS = { cmsa: [['tiangong', .42]], vast: [['haven1', 1], ['haven2', .42]], axiom: [['axiom', .7]], voyager: [['starlab', .9]], 'sierra-space': [['dreamchaser', 1.6]] };
  const lineUp = id => { const own = rocketsOfMaker(id, families, vehicles).map(o => o.member || o), live = own.filter(m => lit(seams[m.id]) || now - Date.parse(m.last || 0) < 3 * 365 * 864e5), pick = [...(live.length ? live : own)].sort((a, b) => (b.n || 0) - (a.n || 0)).slice(0, 4).map(m => ({ k: outlineOf(m.id, m.h, m.d), of: m.id })); if (!pick.length) return null;
    const size = p => sizeOf(p.k), s = Math.max(.42, Math.min(1, 10 / Math.max(...pick.map(p => size(p)[1])))), w = p => (size(p)[0] - 2 * size(p)[2]) * s; pick.sort((a, b) => size(b)[1] - size(a)[1]); const gap = 3, all = pick.reduce((a, p) => a + w(p), 0) + gap * (pick.length - 1); let x = -all / 2; return pick.map(p => { const o = { k: p.k, s, x: x + w(p) / 2, of: p.of }; x += w(p) + gap; return o; }); };
  const makerOf = c => { const path = 'company/' + c.id, K = KNOWN[path], b = BUILDS[c.id], o = K ? K.c : lineUp(c.id) || (b ? b.map(([k, s], i) => ({ k, s, x: b.length > 1 ? (i - .5) * 22 : 0 })) : null); if (!o) return null; const m = mk[c.id], x = makerDetails(c, { ...d, families, launches, now }), base = x.rows.find(r => r.label === 'Based in');
    const own = c.extra ? best(c.id) : [], top = own[0], names = own.map(r => r.name);
    put(path, { line: (m && m.line) || base?.value || (top && words['vehicle/' + top.id].line) || '', seam: m ? m.seam : '', facts: merge(K ? K.f : top ? [['Launches', own.reduce((a, r) => a + (r.n || 0), 0).toLocaleString('en')]].filter(f => f[1] !== '0') : [...(c.founded ? [['Since', String(c.founded)]] : []), ...(c.type ? [['Kind', c.type === 'Government' ? 'Agency' : 'Company']] : [])], m ? m.facts : []), text: K ? K.t : x.text || (names.length > 1 ? `Rockets here: ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}. ` : '') + (top ? story(top, top, now) : ''), key: has(path) ? { label: m || top ? 'See its launches' : 'See its story', path } : null, rows: join(rowsOf(x.rows.filter(r => r.label !== 'Based in' || (m && m.line))).map(q => { const r = rocketsOfMaker(c.id, families, vehicles).find(o => o.member.name === q[0])?.member; return r ? [q[0], r.n ? q[1] : 'not flown yet', 'vehicle/' + r.id] : q; }), K ? K.r : [], x.rows.length ? [] : names.map((n, j) => [n, '', 'vehicle/' + own[j].id])), lit: o.map(q => lit(seams[q.of])) });
    return { path, n: K ? K.n : c.name, h: tallOf(o), c: o }; };
  const makers = grouped(all.map(c => [c, makerOf(c)]).filter(x => x[1]), ([c]) => { const n = countryOf(c.country); return n === 'United States' && !rocketsOfMaker(c.id, families, vehicles).length ? 'United States, stations' : n; }, ['United States', 'United States, stations', ...COUNTRIES.slice(1)])
    .map(([name, l]) => ({ id: slug(name), name, m: l.map(x => x[1]) }));

  // ---- where the eye stands, from how tall the things are
  const halls = META.map((h, i) => ({ ...h, z: undefined, stops: [rockets, stations, missions, makers][i].filter(s => s.m.length).map(s => { const t = Math.max(...s.m.map(m => m.h), 0); return { ...s, top: t || 40, z: h.z && !s.m.some(m => m.stand) ? h.z : 0, x: h.x, r: h.r, ...eyeFor(h, t, s) }; }) }));
  const at = {}; halls.forEach((h, a) => h.stops.forEach((s, b) => s.m.forEach((m, c) => { at[m.path] = [a, b, c]; })));
  for (const f of families) if (f.members.length && !at['vehicle/' + f.id]) { const s = halls[0].stops.findIndex(x => x.id === f.id); if (s >= 0) at['vehicle/' + f.id] = [0, s, 0]; }
  for (const v of vehicles) if (!at['vehicle/' + v.id]) { const s = halls[0].stops.findIndex(x => x.id === v.id || x.m.some(m => m.path.startsWith(`vehicle/${v.id}-`))); if (s >= 0) at['vehicle/' + v.id] = [0, s, 0]; }
  for (const w of Object.values(words)) w.rows = w.rows.map(([k, v, to]) => [k, v, to && (at[to] || has(to)) ? to : '']);
  return { halls, words, at };
}
// back: how far the eye stays away; near: the step towards it; big: how much the picture looks up
function eyeFor(h, t, s) {
  if (h.id === 'makers') return { back: 150, near: 28, big: 0 }; if (h.id === 'stations') return { back: 150, near: 20, big: 0 }; if (h.id === 'missions') return { back: 150, near: s.name === 'On Mars' ? 40 : 24, big: 0 };
  const back = t > 70 ? Math.min(172, 150 + (t - 70) * .45) : 150 - (70 - Math.max(t, 16)) * .5, dist = t > 70 ? Math.min(166, 116 + (t - 70) * .93) : Math.max(58, 116 * (Math.max(t, 10) / 70) ** .6); return { back, near: back - dist, big: Math.max(0, Math.min(1, (t - 75) / 48)) };
}
