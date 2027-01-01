// The launch archive in the app: past flights, one company file at a time, loaded only when a page or the globe asks.
// Each row becomes a launch-shaped object that launchPath() and the drum already understand. A flight whose plan was
// never published gets its rocket's typical profile, and says so (typical: true).
import { RESULT_NAME } from './archive-pack.mjs';
import { asFlown } from './outcome.js';
import { typicalTimeline } from './profiles.js';
import { vehicleIdOf, familyOf } from '../explore/links.js';
import { launchById } from '../sky/launches';

let index = null, indexP = null;
const files = new Map(), lists = new Map(), byId = new Map(), fns = new Set();
export const onArchive = fn => { fns.add(fn); return () => fns.delete(fn); };
const bump = () => fns.forEach(f => f());

export function loadIndex() {
  if (!indexP) indexP = fetch('data/archive/index.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null).then(d => { index = d; bump(); return d; });
  return indexP;
}
export const archiveIndex = () => index;

function unpack(f) {
  return (f.L || []).map(r => {
    const [id, t, mission, rocket, pad, lat, lon, orbit, res, ti, serial, land, site] = r;
    const l = { id, net: new Date(t * 1000).toISOString(), mission, rocket, pad, site: site || '', lat, lon, orbit, status: RESULT_NAME[res] || res, archived: true, prec: 'SEC', providerCo: f.co };
    if (serial || land) {
      const m = /^(.*?)([+-]?)$/.exec(land || ''), lost = land === '!';
      l.boosters = [{ serial: serial || null, landing: land ? { attempt: !lost, success: m[2] === '+' ? true : m[2] === '-' ? false : null, whereAbbr: lost ? null : m[1], where: lost ? null : m[1] } : null }];
    }
    if (ti >= 0 && f.tl[ti]) l.timeline = f.tl[ti].map(e => [e[0], e[1], '']);
    else { l.timeline = typicalTimeline(l, vehicleIdOf(rocket)); l.typical = true; }
    return asFlown(l);
  });
}

/** a company's past flights, newest first (loads the file once) */
export function loadCompany(co) {
  if (!co) return Promise.resolve([]);
  if (files.has(co)) return files.get(co);
  const p = loadIndex().then(ix => (ix && ix.cos && ix.cos[co] ? fetch(`data/archive/${co}.json`).then(r => (r.ok ? r.json() : null)).catch(() => null) : null))
    .then(f => { const L = f ? unpack(f) : []; L.forEach(l => byId.set(l.id, l)); lists.set(co, L); bump(); return L; });
  files.set(co, p);
  return p;
}
/** a company's flights if loaded, else null (and the load starts) */
export function companyFlights(co) { if (!co) return null; if (!lists.has(co)) loadCompany(co); return lists.get(co) || null; }
/** the flights of one rocket page: its own name, or every version for a family page */
export function flightsOf(list, vid, family) {
  return list.filter(l => { const v = vehicleIdOf(l.rocket); return family ? familyOf(l.rocket) === vid || v === vid : v === vid; });
}
/** a launch by id: the live feeds first, then anything the archive has loaded */
export const anyLaunch = id => launchById(id) || byId.get(id) || null;
export const archived = id => byId.get(id) || null;
