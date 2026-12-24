// Explore's model: the written catalogue (catalog.js) joined with the live feeds, plus pages made from the data
// itself, so every rocket, provider, pad and booster named anywhere in Apogee has somewhere to go.
// Nothing here draws; Explore.js and the search index read it.
import { COMPANIES, VEHICLES, STATIONS, MISSIONS, STARSHIP_FLIGHTS, LIFE, DEEP, LIGHT_KM_S, SITES } from './catalog.js';
import { VEH, CO, MIS, slug, shortSite, vehicleIdOf, companyIdOf, padIdOf, boosterIdOf, stationIdOfDest } from './links.js';
import { allLaunches, recentLaunches, onLaunches } from '../sky/launches';
import { station as liveStation, onStations } from '../sky/stations';
import { catalog, onCatalog } from '../sky/catalog';
// @ts-ignore plain JS shared with the data job
import { shortRocket } from '../launch/ics.mjs';

const DONE = new Set(['Success', 'Failure', 'Partial Failure']);

// ---------------------------------------------------------------- change tracking
let ver = 0;
const fns = new Set();
const bump = () => { ver++; memo = null; fns.forEach(f => f()); };
export const onModel = fn => { fns.add(fn); return () => fns.delete(fn); };
let wired = false;
function wire() { if (wired) return; wired = true; onLaunches(bump); onStations(bump); onCatalog(bump); }

// the fleet file (boosters and rocket records) loads only when Explore or search first needs it
let fleet = null, fleetP = null;
export function loadFleet() {
  wire();
  if (fleetP) return fleetP;
  fleetP = fetch('data/fleet.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null)
    .then(d => { fleet = d && d.boosters ? d : { boosters: [], configs: [] }; bump(); });
  return fleetP;
}
export const fleetData = () => fleet || { boosters: [], configs: [] };

// small group totals written alongside sats.json, so Explore's front page shows constellation counts without loading sats.json
let satCounts = null, satCountsP = null;
export function loadSatCounts() {
  wire();
  if (satCountsP) return satCountsP;
  satCountsP = fetch('data/sat-counts.json', { cache: 'no-cache' })
    .then(r => (r.ok ? r.json() : null))
    .catch(() => null)
    .then(d => {
      if (d && typeof d === 'object' && !Array.isArray(d) && d.counts && typeof d.counts === 'object' && !Array.isArray(d.counts)) {
        const clean = {};
        for (const [k, v] of Object.entries(d.counts)) {
          if (typeof v === 'number' && Number.isFinite(v) && v >= 0) clean[k] = v;
        }
        satCounts = clean;
        bump();
      }
      return satCounts;
    });
  return satCountsP;
}

// ---------------------------------------------------------------- matching a launch to its objects (links.js)
export { slug, shortSite, vehicleIdOf, companyIdOf, padIdOf, boosterIdOf, stationIdOfDest, missionIdOf, P } from './links.js';
const vehicleRx = rk => { for (const id in VEH) if (VEH[id].rx.test(rk || '')) return { id, ...VEH[id] }; return null; };

// ---------------------------------------------------------------- the objects
let memo = null;
const pool = () => [...allLaunches(), ...recentLaunches()];

/** every object Explore knows, curated first, then made from the data; memoised until a feed changes */
export function model() {
  wire();
  if (memo) return memo;
  const list = [], by = new Map();
  const add = o => { const k = o.kind + '/' + o.id; if (by.has(k)) return by.get(k); o.path = k; list.push(o); by.set(k, o); return o; };
  const site = (k, id) => { const x = SITES[k] && SITES[k][id]; return x ? { url: x[0], wiki: x[1] } : {}; };
  COMPANIES.forEach(c => add({ ...c, kind: 'company', rx: CO[c.id] || null, ...site('company', c.id) }));
  VEHICLES.forEach(v => add({ ...v, kind: 'vehicle', rx: VEH[v.id] ? VEH[v.id].rx : null, family: !!(VEH[v.id] && VEH[v.id].family), ...site('vehicle', v.id) }));
  STATIONS.forEach(s => add({ ...s, kind: 'station', ...site('station', s.id) }));
  MISSIONS.forEach(m => add({ ...m, kind: 'mission', rx: MIS[m.id] || null }));
  const L = pool(), latest = new Map();
  // rockets, providers and pads seen in the data
  for (const l of L.slice().sort((a, b) => Date.parse(b.net) - Date.parse(a.net))) {
    const vid = vehicleIdOf(l.rocket);
    if (vid && !by.has('vehicle/' + vid)) {
      const fam = vehicleRx(l.rocket);
      add({ kind: 'vehicle', id: vid, name: shortRocket(l.rocket), gen: true, parent: fam && fam.family ? fam.id : null, co: companyIdOf(l), group: 'Flying', status: 'flying', reusable: !!l.reusable, role: l.reusable ? 'Reusable' : '', rx: null });
    }
    if (vid && !latest.has(vid) && l.rocketStats) latest.set(vid, l.rocketStats);
    const cid = companyIdOf(l);
    if (cid && !by.has('company/' + cid)) add({ kind: 'company', id: cid, name: l.provider || l.providerAbbr, aka: l.providerAbbr && l.providerAbbr !== l.provider ? [l.providerAbbr] : [], gen: true, country: l.providerCountry || '', type: l.providerType || '', rx: null });
    const pid = padIdOf(l);
    if (pid && !by.has('pad/' + pid)) add({ kind: 'pad', id: pid, name: l.pad, site: l.site, short: shortSite(l), lat: l.lat, lon: l.lon, country: l.country, tz: l.tz, gen: true });
  }
  // rocket records from the fleet file (every active rocket, even ones not flying this month)
  const cfgs = fleetData().configs || [];
  for (const c of cfgs) {
    const vid = vehicleIdOf(c.name || c.full);
    if (!vid) continue;
    if (!by.has('vehicle/' + vid)) { const fam = vehicleRx(c.name); add({ kind: 'vehicle', id: vid, name: shortRocket(c.name), gen: true, parent: fam && fam.family ? fam.id : null, co: null, coName: c.maker, group: c.active === false ? 'Retired' : 'Flying', status: 'flying', reusable: !!c.reusable, role: c.reusable ? 'Reusable' : '' }); }
    const o = by.get('vehicle/' + vid); o.cfg = o.cfg || c;
    if (!o.url && c.info) o.url = c.info; if (!o.wiki && c.wiki) o.wiki = c.wiki;
  }
  for (const [vid, rs] of latest) { const o = by.get('vehicle/' + vid); if (o) o.stats = rs; }
  // boosters: the fleet file, then anything newer seen on a launch
  const bs = new Map();
  // a booster with no rocket named (older fleet files) is placed by its serial: B10xx Falcon, B1–B99 Super Heavy, GS1 New Glenn
  const bySerial = s => (/^B10\d\d$/i.test(s) ? 'Falcon 9' : /^B\d{1,2}$/i.test(s) ? 'Starship' : /^GS1/i.test(s) ? 'New Glenn' : null);
  for (const b of fleetData().boosters || []) { const id = boosterIdOf(b.serial); if (!id) continue; const config = b.config || bySerial(b.serial); bs.set(id, { ...b, config, vid: vehicleIdOf(config) }); }
  for (const l of L.slice().sort((a, b) => Date.parse(a.net) - Date.parse(b.net))) {
    for (const x of l.boosters || []) {
      const id = boosterIdOf(x.serial); if (!id) continue;
      const done = DONE.has(l.status) || Date.parse(l.net) < Date.now();
      const b = bs.get(id) || { serial: x.serial, vid: vehicleIdOf(l.rocket), config: l.rocket };
      if (x.flights != null) b.flights = Math.max(b.flights || 0, x.flights);
      if (x.landings != null) b.landings = Math.max(b.landings || 0, x.landings);
      if (x.turnaround != null && x.turnaround > 0) b.fastest = b.fastest ? Math.min(b.fastest, x.turnaround) : x.turnaround;
      if (done) b.lastLaunch = l.id; else if (!b.nextLaunch) b.nextLaunch = l.id;
      b.vid = b.vid || vehicleIdOf(l.rocket);
      bs.set(id, b);
    }
  }
  for (const [id, b] of bs) add({ kind: 'booster', id, name: b.serial, gen: true, ...b, booster: b });
  memo = { list, by, boosters: [...bs.values()] };
  return memo;
}

export const get = (kind, id) => model().by.get(kind + '/' + id) || null;
export const companyName = id => { const c = get('company', id); return c ? c.name : ''; };

// ---------------------------------------------------------------- live joins
const sortUp = (a, b) => Date.parse(a.net) - Date.parse(b.net), sortDown = (a, b) => Date.parse(b.net) - Date.parse(a.net);

/** the launches that belong to an object: coming up (soonest first) and recent (newest first) */
export function launchesOf(o) {
  const test = (() => {
    switch (o.kind) {
      case 'vehicle': return o.rx ? (l => o.rx.test(l.rocket || '')) : (l => vehicleIdOf(l.rocket) === o.id);
      case 'company': return o.id === 'nasa' ? (l => companyIdOf(l) === 'nasa' || (l.families || []).includes('nasa')) : (l => companyIdOf(l) === o.id || (o.rx && (l.customers || []).some(c => o.rx.test(c))));
      case 'pad': return l => padIdOf(l) === o.id;
      case 'booster': return l => (l.boosters || []).some(x => boosterIdOf(x.serial) === o.id);
      case 'station': return o.id === 'iss' ? (l => (l.spacecraft || []).some(s => stationIdOfDest(s.dest) === 'iss') || /\bcrew-\d|progress ms|cygnus|dragon crs|htv-x|ax-\d|soyuz ms/i.test(l.mission || ''))
        : o.id === 'tiangong' ? (l => (l.spacecraft || []).some(s => stationIdOfDest(s.dest) === 'tiangong') || /shenzhou|tianzhou/i.test(l.mission || ''))
          : (l => new RegExp('\\b' + o.name.replace(/[^\w ]/g, '.') + '\\b', 'i').test([l.mission, l.name].join(' ')));
      case 'mission': return o.rx ? (l => o.rx.test([l.mission, l.name, ...(l.program || [])].join(' '))) : (() => false);
      default: return () => false;
    }
  })();
  const now = Date.now(), A = allLaunches(), R = recentLaunches();
  const up = A.filter(l => test(l) && !(DONE.has(l.status) && now - Date.parse(l.net) > 3 * 3600e3)).sort(sortUp);
  const seen = new Set(up.map(l => l.id));
  const recent = [...R, ...A.filter(l => DONE.has(l.status))].filter(l => test(l) && !seen.has(l.id) && seen.add(l.id)).sort(sortDown);
  return { up, recent };
}

/** a vehicle's boosters, most-flown first */
export function fleetOf(o) {
  const m = model();
  const kids = o.family ? new Set(m.list.filter(x => x.kind === 'vehicle' && x.parent === o.id).map(x => x.id)) : null;
  return m.boosters.filter(b => b.vid === o.id || (kids && kids.has(b.vid)) || (o.rx && b.config && o.rx.test(b.config))).sort((a, b) => (b.flights || 0) - (a.flights || 0));
}
/** a family's versions (Long March 2D, 3B …), most-flown first */
export function variantsOf(o) { return model().list.filter(x => x.kind === 'vehicle' && x.parent === o.id).sort((a, b) => ((b.stats || b.cfg || {}).launches || 0) - ((a.stats || a.cfg || {}).launches || 0)); }

/** the record: from the most recent launch of this rocket, else the fleet file's config */
export function statsOf(o) {
  if (o.stats) return o.stats;
  if (o.cfg) return { launches: o.cfg.launches, ok: o.cfg.ok, failed: o.cfg.failed, streak: o.cfg.streak, landings: o.cfg.landings, maiden: o.cfg.maiden, leo: o.cfg.leo, height: o.cfg.height };
  if (o.rx) { const L = pool().filter(l => o.rx.test(l.rocket || '') && l.rocketStats).sort(sortDown); if (L.length) return L[0].rocketStats; }
  return null;
}

/** records worth a headline on the Vehicles shelf */
export function records() {
  const bs = model().boosters.filter(b => b.flights);
  const most = bs.slice().sort((a, b) => b.flights - a.flights)[0] || null;
  const fast = bs.filter(b => b.fastest > 0).sort((a, b) => a.fastest - b.fastest)[0] || null;
  const f9 = get('vehicle', 'falcon-9'), f9s = f9 && statsOf(f9);
  return { most, fast, f9landings: f9s && f9s.landings, leaders: bs.slice().sort((a, b) => b.flights - a.flights).slice(0, 6) };
}

/** Starship's record: the written history plus any flight the feed has seen since */
export function starshipFlights() {
  const out = STARSHIP_FLIGHTS.map(([n, d, r, note]) => ({ n, t: Date.parse(d), r, note }));
  const last = out[out.length - 1].t;
  const known = new Set(out.map(f => f.n.toLowerCase()));
  for (const l of recentLaunches().filter(x => /starship/i.test(x.rocket || '') && DONE.has(x.status) && Date.parse(x.net) > last + 86400e3 && !known.has(String(x.mission || '').replace(/^Starship\s*/i, '').toLowerCase())).sort(sortUp))
    out.push({ n: (l.mission || '').replace(/^Starship\s*/i, '') || 'Flight', t: Date.parse(l.net), r: l.status === 'Success' ? 'ok' : l.status === 'Failure' ? 'fail' : 'part', id: l.id });
  const integrated = out.filter(f => !/^SN/.test(f.n));
  let streak = 0; for (let i = out.length - 1; i >= 0 && out[i].r === 'ok'; i--) streak++;
  return { flights: out, n: out.length, integrated: integrated.length, ok: out.filter(f => f.r === 'ok').length, part: out.filter(f => f.r === 'part').length, fail: out.filter(f => f.r === 'fail').length, streak };
}

/** who is aboard and what is docked (ISS and Tiangong, from the hourly feed) */
export function crewOf(o) { return o.live ? liveStation(o.live) : null; }

/** live satellite count for a constellation: uses the full catalogue when loaded, else data/sat-counts.json */
export function satCount(group) {
  const c = catalog();
  if (c) return c.counts[group] || 0;
  return satCounts && typeof satCounts[group] === 'number' ? satCounts[group] : null;
}
export function shellsOf(group) { const c = catalog(); return group === 'starlink' && c ? c.shells : []; }

/** distance (km) and one-way light time (s) to a deep-space craft, now */
export function deep(key, t = Date.now()) {
  const d = DEEP[key]; if (!d) return null;
  const km = d.refKm + d.kms * (t - d.refT) / 1000;
  return { km, light: km / LIGHT_KM_S, exact: d.exact, name: d.name };
}

/** design life against actual life (years) */
export function lifeRows(t = Date.now()) {
  return LIFE.map(id => MISSIONS.find(m => m.id === id)).filter(Boolean).map(m => ({ id: m.id, name: m.name.replace(/ Space Telescope| X-ray Observatory/, ''), plan: m.plan, act: (t - Date.parse(m.launched)) / (365.25 * 86400e3) }));
}

/** the signal-delay ladder: one-way light time from Earth, near to far */
export function ladder(t = Date.now()) {
  const AU = 149597870.7;
  // Mars and Jupiter from simple circular orbits (good to a few percent: this is a ladder, not navigation)
  const d = (t - Date.UTC(2000, 0, 1, 12)) / 86400e3, ang = (L0, n) => ((L0 + n * d) % 360) * Math.PI / 180;
  const e = ang(100.46, 0.98561), dist = (a, L0, n) => { const p = ang(L0, n); return Math.hypot(a * Math.cos(p) - Math.cos(e), a * Math.sin(p) - Math.sin(e)) * AU; };
  const rows = [['ISS', 420, 'station', 'iss'], ['The Moon', 384400, 'mission', 'artemis'], ['James Webb', 1.5e6, 'mission', 'jwst'], ['Mars', dist(1.5237, 355.45, 0.52403), 'mission', 'perseverance'], ['Jupiter', dist(5.2034, 34.40, 0.08309), 'mission', 'europa-clipper']];
  for (const k of ['nh', 'v2', 'v1']) { const x = deep(k, t); rows.push([x.name, x.km, 'mission', { nh: 'new-horizons', v2: 'voyager-2', v1: 'voyager-1' }[k], !x.exact]); }
  return rows.map(([name, km, kind, id, approx]) => ({ name, km, s: km / LIGHT_KM_S, path: kind + '/' + id, approx: !!approx }));
}

/** the station timeline: every station on one axis */
export function stationSpans() {
  return STATIONS.map(s => ({ id: s.id, name: s.short || s.name, from: s.from, to: s.to, status: s.status, net: s.net || '' })).sort((a, b) => a.from - b.from);
}
