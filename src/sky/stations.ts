// Who is aboard each crewed station and what is docked, from public/data/stations.json (Launch Library 2).
export interface Station {
  id: number; name: string; crew: number | null; expeditions: string[];
  docked: { port: string; craft: { name: string; kind: string | null } }[];
  people: { name: string; role: string | null; agency: string | null; expedition: string }[];
}
let list: Station[] = [];
const listeners = new Set<() => void>();
export const onStations = (fn: () => void) => { listeners.add(fn); return () => listeners.delete(fn); };

let timer = 0;
export async function loadStations(url = 'data/stations.json') {
  if (!timer) timer = window.setInterval(() => loadStations(url), 30 * 60e3);
  try {
    const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw new Error(String(r.status));
    list = (await r.json()).stations || []; listeners.forEach(f => f());
  } catch (e) { console.warn('Apogee: no station data', e); }
}

/** 'iss' or 'css' (Tiangong) */
export function station(id: 'iss' | 'css') {
  return list.find(s => id === 'iss' ? /international space station/i.test(s.name) : /tiangong/i.test(s.name)) || null;
}

// "Crew Dragon and Soyuz docked": the visiting vehicle families, crewed ones first
export function dockedLine(s: Station) {
  const fam = [...new Set(s.docked.map(d => (d.craft.kind || d.craft.name).replace(/-MS$/, ' MS').replace(/ XL$/, '').replace(/\s+\d.*$/, '')))];
  const crewed = fam.filter(f => /dragon|soyuz|shenzhou|starliner/i.test(f)), rest = fam.filter(f => !crewed.includes(f));
  const all = [...crewed, ...rest];
  return all.length ? (all.length > 2 ? all.slice(0, 2).join(', ') + ' +' + (all.length - 2) : all.join(' and ')) + ' docked' : 'Nothing docked';
}
