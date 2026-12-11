// The launch archive, shared by the data job (packing) and the app (unpacking): every finished launch since 2000,
// one file per company, small enough to load when a page first asks for it.
//   data/archive/index.json   { v, at, cursor, done, cos: { co: { n, first, last, rockets: { name: n } } } }
//   data/archive/<co>.json     { v, co, tl: [timeline, …], L: [row, …] }
// A row: [id, net (unix s), mission, rocket, pad, lat, lon, orbit, result S/F/P, timeline index or -1, booster, landing, site]
// landing: '' none · '<where>+' landed · '<where>-' lost · '<where>' attempted, outcome unknown · '!' flown expendable.
// Timelines keep only time and event name, and each distinct one is stored once (Starlink flights share theirs).
export const RESULT = { Success: 'S', Failure: 'F', 'Partial Failure': 'P' };
export const RESULT_NAME = { S: 'Success', F: 'Failure', P: 'Partial Failure' };

export function rowOf(p, tlIndex) {
  const b = (p.boosters || [])[0] || {}, ld = b.landing;
  const land = ld ? (ld.attempt ? (ld.whereAbbr || ld.where || '?') + (ld.success === true ? '+' : ld.success === false ? '-' : '') : '!') : '';
  const tl = (p.timeline || []).filter(e => e[0] >= -30).map(e => [e[0], e[1]]);
  return [p.id, Math.round(Date.parse(p.net) / 1000), p.mission || p.name || '', p.rocket || '', p.pad || '', p.lat, p.lon, p.orbit || '', RESULT[p.status] || '?',
    tl.length ? tlIndex(tl) : -1, b.serial || '', land, (p.site || '').split(',')[0]];
}

/** merge finished launches into the archive files (in memory): files = { co: { v, co, tl, L } } */
export function mergeArchive(files, packed, coOf) {
  const touched = new Set();
  for (const p of packed) {
    if (!RESULT[p.status] || p.lat == null) continue;
    const co = coOf(p); if (!co) continue;
    const f = files[co] || (files[co] = { v: 1, co, tl: [], L: [] });
    if (!f._tk) { f._tk = new Map(f.tl.map((t, i) => [JSON.stringify(t), i])); f._ix = new Map(f.L.map((r, i) => [r[0], i])); }
    const tlIndex = tl => { const k = JSON.stringify(tl); if (!f._tk.has(k)) { f._tk.set(k, f.tl.length); f.tl.push(tl); } return f._tk.get(k); };
    const row = rowOf(p, tlIndex), at = f._ix.get(row[0]);
    if (at == null) { f._ix.set(row[0], f.L.length); f.L.push(row); touched.add(co); }
    else if (JSON.stringify(f.L[at]) !== JSON.stringify(row)) { f.L[at] = row; touched.add(co); }
  }
  for (const co of touched) { const f = files[co]; f.L.sort((a, b) => b[1] - a[1]); f._ix = new Map(f.L.map((r, i) => [r[0], i])); }
  return touched;
}

/** the index's summary of one company file */
export function summarise(f) {
  const rockets = {};
  for (const r of f.L) rockets[r[3]] = (rockets[r[3]] || 0) + 1;
  return { n: f.L.length, first: f.L.length ? f.L[f.L.length - 1][1] : null, last: f.L.length ? f.L[0][1] : null, rockets };
}
/** JSON for a file, without the in-memory lookups, and with timelines no row uses any more dropped */
export function fileJSON(f) {
  const used = new Set(f.L.map(r => r[9]).filter(i => i >= 0)), map = new Map(), tl = [];
  f.tl.forEach((t, i) => { if (used.has(i)) { map.set(i, tl.length); tl.push(t); } });
  return JSON.stringify({ v: 1, co: f.co, tl, L: f.L.map(r => (r[9] >= 0 ? [...r.slice(0, 9), map.get(r[9]), ...r.slice(10)] : r)) });
}
