// The words in the halls: the fixed ones from places.js, joined with what the app knows right now (next launches,
// records, who is flying). Pure: hand it the data, get { path: { line, facts, seam, text, key, rows, lit } } back.
import { hallStops } from '../hall.js';
import { stationStops, missionStops, makerStops, makerDetails } from '../halls.js';
import { rocketDetails } from '../details.js';
import { HALLS } from './places.js';

const FAMILY = ['falcon', 'starship', 'new-glenn'];
// facts: the fixed ones, with every one the data knows better replaced; three at most, in the order of the data
const merge = (own, live) => { const out = live.map(([k, v]) => [k, v]); for (const [k, v] of own) if (v && !out.some(o => o[0] === k)) out.push([k, v]); return out.slice(0, 3); };
const join = (...lists) => { const out = []; for (const r of lists.flat()) if (!out.some(o => o[0] === r[0] && o[1] === r[1])) out.push(r); return out; };
const go = s => s === 'go' || s === 'live' || s === 'hold';
const fmtKm = km => (km >= 1e9 ? (km / 1e9).toFixed(1) + ' bn km' : Math.round(km / 1e6) + ' million km');

/**
 * @param {{ families?: any[], launches?: any[], fleet?: any, stations?: any[], missions?: any[], companies?: any[],
 *   vehicles?: any[], now?: number, timeZone?: string, distance?: (key: string) => number | null, has?: (path: string) => boolean }} d
 */
export function hallWords(d) {
  const now = d.now ?? Date.now(), families = d.families || [], launches = d.launches || [], opt = { timeZone: d.timeZone }, out = {};
  const has = d.has || (() => true), rockets = {}, seams = {};
  for (const s of hallStops(families, launches, now, opt)) for (const m of s.members) { seams[m.id] = m.seam; if (FAMILY.includes(s.id)) rockets[m.id] = { ...m, raw: families.find(f => f.id === s.id)?.members.find(x => x.id === m.id) }; }
  const flat = stops => Object.fromEntries(stops.flatMap(s => s.members.map(m => [m.id, m])));
  const lines = { ...flat(stationStops(d.stations || [], now)), ...flat(missionStops(d.missions || [], now)) }, makers = flat(makerStops(d.companies || [], families, launches, now, opt));
  const link = to => (to && has(to) ? to : '');
  for (const h of HALLS) for (const s of h.stops) for (const t of s.m || []) {
    const id = t.path.split('/')[1], o = { line: '', seam: '', facts: t.f.map(([k, v, k2]) => [k, k2 ? (d.distance?.(k2) ? fmtKm(d.distance(k2)) : '') : v]).filter(f => f[1]), text: t.t, key: null, rows: t.r, lit: t.c.map(() => '') };
    if (h.id === 'rockets') { const m = rockets[id]; if (m) { const x = rocketDetails(m.raw, { ...d, launches, now }); Object.assign(o, { line: m.line, seam: m.seam, facts: merge(t.f, m.facts), key: x.key && (x.key.label === 'See the next launch' ? { label: x.key.label, launch: x.key.to } : has(t.path) ? { label: x.key.label, path: t.path } : null), rows: join(x.rows.map(r => [r.label, r.value, r.to || '']), t.r) }); } o.lit = t.c.map(() => o.seam); }
    else if (h.id === 'makers') {
      const m = makers[id], x = makerDetails((d.companies || []).find(c => c.id === id), { ...d, families, launches, now }), base = x.rows.find(r => r.label === 'Based in');
      if (m) Object.assign(o, { line: m.line, seam: m.seam, facts: merge(t.f, m.facts) }); else if (base) o.line = base.value;
      o.rows = join(x.rows.filter(r => r.label !== 'Based in').map(r => [r.label, r.value, r.to || '']), t.r); o.key = has(t.path) ? { label: 'See its launches', path: t.path } : null; o.lit = t.c.map(c => seams[c.of] || '');
    } else {
      const m = lines[id], c = [...(d.stations || []), ...(d.missions || [])].find(x => x.id === id); if (m) { o.line = m.line; o.seam = m.seam; } o.lit = t.c.map(() => o.seam);
      o.key = c?.osel ? { label: 'Show it in orbit', osel: c.osel } : has(t.path) ? { label: c?.deep ? 'Show its path' : h.id === 'stations' && c?.status === 'coming' ? 'See its programme' : 'See its story', path: t.path } : null;
    }
    o.rows = o.rows.map(([k, v, to]) => [k, v, link(to)]); o.lit = o.lit.map(x => (go(x) ? x : ''));
    out[t.path] = o;
  }
  return out;
}
