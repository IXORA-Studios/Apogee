// Pure presentation helpers for the other Explore halls (Stations, Missions & science, Makers):
// returns the same stop ({ id, name, openOn, members }) and details ({ text, key, rows }) shapes
// as src/explore/hall.js and src/explore/details.js. Nothing here touches the DOM or network.
// @ts-ignore plain JS shared with the data job
import { familyOfRocket, nextLaunchesByMember } from './families.mjs';
import { lineFor, seamFor } from './hall.js';
import { firstTwoSentences } from './details.js';
import { COMPANIES, VEHICLES } from './catalog.js';
import { slug } from './links.js';
import { statusOf } from '../launch/LaunchesTab.js';

const SHORT_MONTHS = {
  jan: 'January', feb: 'February', mar: 'March', apr: 'April', may: 'May', jun: 'June',
  jul: 'July', aug: 'August', sep: 'September', oct: 'October', nov: 'November', dec: 'December',
};
const FULL_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

// Country (as written in catalog.js) to Maker-hall region.
export const COUNTRY_TO_REGION = {
  'United States': 'United States',
  'United States · New Zealand': 'United States',
  'Canada': 'United States',
  'Europe': 'Europe',
  'France': 'Europe',
  'Italy': 'Europe',
  'Germany': 'Europe',
  'United Kingdom': 'Europe',
  'Spain': 'Europe',
  'Sweden': 'Europe',
  'Norway': 'Europe',
  'Ukraine': 'Europe',
  'China': 'Asia',
  'India': 'Asia',
  'Japan': 'Asia',
  'South Korea': 'Asia',
  'North Korea': 'Asia',
  'Iran': 'Asia',
  'Israel': 'Asia',
  'Russia': 'Russia',
  'Soviet Union': 'Russia',
  'Soviet Union · Russia': 'Russia',
};

const REGION_ORDER = ['United States', 'Europe', 'Asia', 'Russia'];

const STATION_STOPS = [
  { id: 'crewed-now', name: 'Crewed now', status: 'crewed' },
  { id: 'on-the-way', name: 'On the way', status: 'coming' },
  { id: 'retired', name: 'Retired', status: 'retired' },
];

// Explicit mission "where" classifications — never guess; anything else falls back to entry.where.
const EARTH_ORBIT_WHERE = /^(?:Low Earth|High Earth|Geosynchronous|Geostationary|Sun-synchronous|Polar|Highly elliptical)\s+orbit$/i;
const LEFT_EARTH_WHERE = /^(?:Interstellar space|Kuiper Belt|On the way to |Trojan asteroids|Orbiting (?:Mars|the Sun|the Moon|Jupiter|Saturn|Venus|Mercury)|Sun[–-]Earth L[12])$/i;

function expandMonthYear(text) {
  const s = String(text || '').trim();
  const m = s.match(/^([A-Za-z]{3,9})\s+(\d{4})$/);
  if (!m) return s;
  const full = SHORT_MONTHS[m[1].toLowerCase().slice(0, 3)];
  return full ? `${full} ${m[2]}` : s;
}

function monthYearFromISO(iso) {
  if (typeof iso !== 'string') return '';
  const m = iso.trim().match(/^(\d{4})-(\d{2})(?:-(\d{2}))?/);
  if (!m) return '';
  const mo = Number(m[2]);
  if (!Number.isInteger(mo) || mo < 1 || mo > 12) return '';
  return `${FULL_MONTHS[mo - 1]} ${m[1]}`;
}

function launchDateMs(entry) {
  if (!entry || typeof entry !== 'object') return NaN;
  if (typeof entry.launched === 'string' && entry.launched.trim()) {
    const t = Date.parse(entry.launched);
    if (Number.isFinite(t)) return t;
  }
  if (typeof entry.year === 'number' && Number.isFinite(entry.year)) {
    return Date.UTC(entry.year, 0, 1);
  }
  return NaN;
}

function joinFact(val, unit) {
  const v = val == null ? '' : String(val).trim();
  const u = unit == null ? '' : String(unit).trim();
  if (!v) return '';
  if (!u) return v;
  return /^[°%]/.test(u) ? `${v}${u}` : `${v} ${u}`;
}

function catalogFacts(entry, start = 0, end = 3) {
  if (!Array.isArray(entry?.facts)) return [];
  const out = [];
  for (const f of entry.facts.slice(start, end)) {
    if (!Array.isArray(f)) continue;
    const label = typeof f[0] === 'string' ? f[0].trim() : '';
    const value = joinFact(f[1], f[2]);
    if (label && value) out.push([label, value]);
  }
  return out;
}

function regionOf(country) {
  if (typeof country !== 'string' || !country.trim()) return null;
  const raw = country.trim();
  if (COUNTRY_TO_REGION[raw]) return COUNTRY_TO_REGION[raw];
  const first = raw.split(/[·/,]/)[0].trim();
  return COUNTRY_TO_REGION[first] || null;
}

// ---------------------------------------------------------------- Stations

function comingStationLine(net) {
  if (typeof net !== 'string') return 'No date yet';
  const raw = net.trim();
  if (!raw || /^unscheduled$|^tbd$|^not set$/i.test(raw)) return 'No date yet';

  // "Late 2020s" -> "Late in the 2020s", "Early 2030s" -> "Early in the 2030s"
  const dec = raw.match(/^(early|late)\s+(\d{4}s)$/i);
  if (dec) {
    const part = dec[1][0].toUpperCase() + dec[1].slice(1).toLowerCase();
    return `${part} in the ${dec[2]}`;
  }

  // Strip optional module prefix + "NET" (e.g. "NET Q1 2027", "PPTM NET 2027", "NET Jun 2027")
  const netMatch = raw.match(/\bNET\s+(.+)$/i);
  const body = (netMatch ? netMatch[1] : raw).trim();
  if (!body) return 'No date yet';

  const qtr = body.match(/^Q([1-4])\s+(\d{4})$/i);
  if (qtr) {
    const part = qtr[1] === '1' ? 'early' : qtr[1] === '4' ? 'late' : 'mid';
    return `Not before ${part} ${qtr[2]}`;
  }

  return `Not before ${expandMonthYear(body)}`;
}

function stationLine(s) {
  if (s.status === 'crewed') {
    const crewedFact = Array.isArray(s.facts) ? s.facts.find(f => Array.isArray(f) && f[0] === 'Crewed since' && f[1]) : null;
    if (crewedFact) return `Crewed since ${expandMonthYear(crewedFact[1])}`;
    if (typeof s.from === 'number' && Number.isFinite(s.from)) return `In orbit since ${s.from}`;
    return 'In orbit';
  }
  if (s.status === 'coming') return comingStationLine(s.net);
  if (s.status === 'retired') {
    if (typeof s.from === 'number' && Number.isFinite(s.from) && typeof s.to === 'number' && Number.isFinite(s.to)) {
      return `In orbit from ${s.from} to ${s.to}`;
    }
    if (typeof s.from === 'number' && Number.isFinite(s.from)) return `In orbit since ${s.from}`;
    return '';
  }
  return '';
}

/**
 * Build Explore station-hall stops grouped by status ("Crewed now", "On the way", "Retired").
 * Empty stops are omitted. Inside each stop, stations are ordered oldest first by `from`.
 */
export function stationStops(stations, now = Date.now()) {
  if (!Array.isArray(stations)) return [];
  const valid = stations.filter(s => s && typeof s === 'object' && typeof s.id === 'string' && s.id && typeof s.name === 'string' && s.name);
  const stops = [];

  for (const def of STATION_STOPS) {
    const matching = valid
      .map((s, idx) => ({ s, idx }))
      .filter(({ s }) => s.status === def.status)
      .sort((a, b) => {
        const af = typeof a.s.from === 'number' && Number.isFinite(a.s.from) ? a.s.from : Infinity;
        const bf = typeof b.s.from === 'number' && Number.isFinite(b.s.from) ? b.s.from : Infinity;
        return af - bf || a.idx - b.idx;
      });

    if (!matching.length) continue;

    const members = matching.map(({ s }) => ({
      id: s.id,
      name: s.name,
      line: stationLine(s),
      facts: catalogFacts(s, 0, 3),
      seam: s.status === 'crewed' ? 'live' : '',
      height: null,
    }));

    const openOn = def.status === 'retired' ? members[members.length - 1].id : members[0].id;
    stops.push({ id: def.id, name: def.name, openOn, members });
  }

  void now;
  return stops;
}

// ---------------------------------------------------------------- Missions

function missionLine(m) {
  const landedFact = Array.isArray(m.facts) ? m.facts.find(f => Array.isArray(f) && f[0] === 'Landed' && f[1]) : null;
  if (landedFact) {
    const when = expandMonthYear(landedFact[1]);
    if (m.group === 'Mars' || /\bMars\b/i.test(String(m.where || ''))) {
      return `On Mars since ${when}`;
    }
    return `Landed in ${when}`;
  }

  const when = monthYearFromISO(m.launched);
  const where = typeof m.where === 'string' ? m.where.trim() : '';

  if (when) {
    if (EARTH_ORBIT_WHERE.test(where)) return `In orbit since ${when}`;
    if (m.group === 'Deep space' || m.deep || LEFT_EARTH_WHERE.test(where)) return `Left in ${when}`;
  }

  return where;
}

/**
 * Build Explore mission-hall stops: one stop per catalogue `group` in catalogue order.
 * Inside each stop, missions are ordered by launch date (oldest first); `openOn` is the latest
 * launched mission (except Voyager 1 for "Deep space").
 */
export function missionStops(missions, now = Date.now()) {
  if (!Array.isArray(missions)) return [];
  const valid = missions.filter(m => m && typeof m === 'object' && typeof m.id === 'string' && m.id && typeof m.name === 'string' && m.name && typeof m.group === 'string' && m.group.trim());

  const groups = new Map();
  for (const m of valid) {
    const g = m.group.trim();
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(m);
  }

  const stops = [];
  for (const [groupName, list] of groups) {
    const ranked = list
      .map((m, idx) => ({ m, idx, t: launchDateMs(m) }))
      .sort((a, b) => {
        const aHas = Number.isFinite(a.t), bHas = Number.isFinite(b.t);
        if (aHas !== bHas) return aHas ? -1 : 1;
        if (aHas && a.t !== b.t) return a.t - b.t;
        return a.idx - b.idx;
      });

    if (!ranked.length) continue;

    const members = ranked.map(({ m }) => ({
      id: m.id,
      name: m.name,
      line: missionLine(m),
      facts: catalogFacts(m, 0, 3),
      seam: '',
      height: null,
    }));

    let openOn;
    if (groupName === 'Deep space' && members.some(m => m.id === 'voyager-1')) {
      openOn = 'voyager-1';
    } else {
      const withDate = ranked.filter(r => Number.isFinite(r.t));
      openOn = withDate.length ? withDate[withDate.length - 1].m.id : members[0].id;
    }

    stops.push({ id: slug(groupName) || groupName, name: groupName, openOn, members });
  }

  void now;
  return stops;
}

// ---------------------------------------------------------------- Makers

function rocketsOfMaker(companyId, families) {
  const seen = new Map();
  for (const fam of Array.isArray(families) ? families : []) {
    if (!fam || typeof fam !== 'object' || !fam.id) continue;
    if (!Array.isArray(fam.co) || !fam.co.includes(companyId)) continue;
    for (const m of Array.isArray(fam.members) ? fam.members : []) {
      if (!m || typeof m !== 'object' || !m.id || seen.has(m.id)) continue;
      seen.set(m.id, { famId: fam.id, member: m });
    }
  }
  return [...seen.values()];
}

/**
 * Build Explore maker-hall stops grouped by region ("United States", "Europe", "Asia", "Russia").
 * Includes only makers with at least one rocket in `families` (rockets.json), ordered by year founded.
 * `openOn` is the maker whose rocket flies next (same rule as hall.js).
 */
export function makerStops(companies, families, launches, now = Date.now(), opts = {}) {
  if (!Array.isArray(companies) || !Array.isArray(families)) return [];
  const nowMs = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
  const tz = opts && typeof opts.timeZone === 'string' && opts.timeZone ? opts.timeZone : undefined;
  const nextByMember = nextLaunchesByMember(launches, nowMs);

  const byRegion = new Map(REGION_ORDER.map(r => [r, []]));

  for (let idx = 0; idx < companies.length; idx++) {
    const c = companies[idx];
    if (!c || typeof c !== 'object' || typeof c.id !== 'string' || !c.id || typeof c.name !== 'string' || !c.name) continue;
    const region = regionOf(c.country);
    if (!region || !byRegion.has(region)) continue;

    const owned = rocketsOfMaker(c.id, families);
    if (!owned.length) continue;

    // Sort maker's rockets with tallest last (unknown heights first, then ascending height)
    const sortedRockets = owned.slice().sort((a, b) => {
      const ah = typeof a.member.h === 'number' && Number.isFinite(a.member.h) && a.member.h > 0 ? a.member.h : -1;
      const bh = typeof b.member.h === 'number' && Number.isFinite(b.member.h) && b.member.h > 0 ? b.member.h : -1;
      if (ah !== bh) return ah - bh;
      const af = typeof a.member.first === 'number' && Number.isFinite(a.member.first) ? a.member.first : Infinity;
      const bf = typeof b.member.first === 'number' && Number.isFinite(b.member.first) ? b.member.first : Infinity;
      return af - bf || a.member.id.localeCompare(b.member.id);
    });

    const flownCount = sortedRockets.filter(({ member }) => typeof member.n === 'number' && Number.isFinite(member.n) && member.n > 0).length;
    const heights = sortedRockets.map(({ member }) => member.h).filter(h => typeof h === 'number' && Number.isFinite(h) && h > 0);
    const maxH = heights.length ? Math.max(...heights) : null;

    // Soonest active/upcoming launch among all of this maker's rockets (same rule as hall.js)
    let bestNext = null;
    let latestPast = -Infinity;
    for (const { famId, member } of sortedRockets) {
      const hit = nextByMember.get(famId + '\0' + member.id);
      if (hit && (!bestNext || hit.t < bestNext.t)) {
        bestNext = { t: hit.t, launch: hit.launch, member };
      }
      const lm = typeof member.last === 'string' ? Date.parse(member.last) : NaN;
      if (Number.isFinite(lm) && lm > latestPast) latestPast = lm;
    }

    let line = typeof c.base === 'string' ? c.base.trim() : '';
    let seam = '';
    if (bestNext) {
      const st = statusOf(bestNext.launch, nowMs);
      line = lineFor(bestNext.member, bestNext.launch, st, nowMs, tz);
      seam = seamFor(st);
    }

    const facts = [];
    if (typeof c.founded === 'number' && Number.isFinite(c.founded)) facts.push(['Since', String(c.founded)]);
    if (flownCount > 0) facts.push(['Rockets', flownCount.toLocaleString('en')]);
    if (maxH != null) facts.push(['Tallest', `${Math.round(maxH)} m`]);

    byRegion.get(region).push({
      founded: typeof c.founded === 'number' && Number.isFinite(c.founded) ? c.founded : Infinity,
      idx,
      nextT: bestNext ? bestNext.t : Infinity,
      latestPast,
      entry: {
        id: c.id,
        name: c.name,
        line,
        facts,
        seam,
        height: maxH,
        rockets: sortedRockets.map(({ member }) => member.id),
      },
    });
  }

  const stops = [];
  for (const region of REGION_ORDER) {
    const items = byRegion.get(region);
    if (!items || !items.length) continue;

    items.sort((a, b) => a.founded - b.founded || a.idx - b.idx);

    const flying = items.filter(it => Number.isFinite(it.nextT)).sort((a, b) => a.nextT - b.nextT);
    let openOn;
    if (flying.length) {
      openOn = flying[0].entry.id;
    } else {
      const recent = items.filter(it => Number.isFinite(it.latestPast)).sort((a, b) => b.latestPast - a.latestPast);
      openOn = recent.length ? recent[0].entry.id : items[0].entry.id;
    }

    stops.push({
      id: slug(region) || region,
      name: region,
      openOn,
      members: items.map(it => it.entry),
    });
  }

  return stops;
}

// ---------------------------------------------------------------- Details

const resolveList = (opts, key, fallback) => {
  if (opts && typeof opts === 'object' && key in opts) {
    return Array.isArray(opts[key]) ? opts[key] : [];
  }
  return fallback;
};

function findCatalogueCompany(coId, companies) {
  if (!coId || typeof coId !== 'string') return null;
  return companies.find(c => c && typeof c === 'object' && c.id === coId && typeof c.name === 'string' && c.name.trim()) || null;
}

function findCatalogueVehicleById(id, vehicles) {
  if (!id || typeof id !== 'string') return null;
  return vehicles.find(v => v && typeof v === 'object' && v.id === id) || null;
}

function findCatalogueVehicleForMember(member, vehicles) {
  if (!member || typeof member !== 'object') return null;
  const info = familyOfRocket(member.name);
  const memberId = typeof member.id === 'string' ? member.id : (info ? info.member : '');
  return vehicles.find(v => {
    if (!v || typeof v !== 'object' || v.family) return false;
    if (v.id === memberId) return true;
    const vi = familyOfRocket(v.name);
    return !!vi && (vi.member === memberId || (!!info && vi.member === info.member));
  }) || null;
}

/** Detail panel data for a station entry from catalog.js. */
export function stationDetails(station, opts) {
  if (!station || typeof station !== 'object' || !station.id) return { text: '', key: null, rows: [] };
  const companies = resolveList(opts, 'companies', COMPANIES);
  const vehicles = resolveList(opts, 'vehicles', VEHICLES);

  const text = firstTwoSentences(station.about);
  const key = (typeof station.osel === 'string' && station.osel.trim())
    ? { label: 'Show it in orbit', to: station.osel.trim() }
    : null;

  const rows = [];
  for (const [label, value] of catalogFacts(station, 3, Infinity)) {
    rows.push({ label, value, to: null });
  }

  const co = findCatalogueCompany(station.co, companies);
  if (co) {
    rows.push({
      label: station.status === 'coming' ? 'Built by' : 'Flown by',
      value: co.name.trim(),
      to: `company/${co.id}`,
    });
  }

  if (station.id === 'iss') {
    const f9 = findCatalogueVehicleById('falcon-9', vehicles);
    if (f9) rows.push({ label: 'Crews fly on', value: 'Falcon 9', to: `vehicle/${f9.id}` });
    const soyuz = findCatalogueVehicleById('soyuz', vehicles);
    if (soyuz) rows.push({ label: 'Crews fly on', value: 'Soyuz', to: `vehicle/${soyuz.id}` });
  }

  return { text, key, rows: rows.slice(0, 6) };
}

/** Detail panel data for a mission entry from catalog.js. */
export function missionDetails(mission, opts) {
  if (!mission || typeof mission !== 'object' || !mission.id) return { text: '', key: null, rows: [] };
  const companies = resolveList(opts, 'companies', COMPANIES);

  const text = firstTwoSentences(mission.about);
  let key = null;
  if (typeof mission.osel === 'string' && mission.osel.trim()) {
    key = { label: 'Show it in orbit', to: mission.osel.trim() };
  } else if (typeof mission.deep === 'string' && mission.deep.trim()) {
    key = { label: 'Show its path', to: mission.deep.trim() };
  }

  const co = findCatalogueCompany(mission.co, companies);
  const rows = [];
  for (const [label, value] of catalogFacts(mission, 3, Infinity)) {
    if (co && label === 'Agency' && value.toLowerCase() === co.name.trim().toLowerCase()) continue;
    rows.push({ label, value, to: null });
  }

  if (co) {
    rows.push({ label: 'Flown by', value: co.name.trim(), to: `company/${co.id}` });
  } else if (typeof mission.coName === 'string' && mission.coName.trim()) {
    const alreadyHas = rows.some(r => r.value.toLowerCase() === mission.coName.trim().toLowerCase());
    if (!alreadyHas) rows.push({ label: 'Flown by', value: mission.coName.trim(), to: null });
  }

  return { text, key, rows: rows.slice(0, 6) };
}

const ACTIVE_WINDOW_MS = 3 * 365.25 * 86400e3;

function rocketState(member, famId, veh, fleet, nextByMember, nowMs) {
  if (veh && (veh.status === 'flying' || veh.status === 'retiring')) return 'flying';
  if (veh && veh.status === 'retired') return 'retired';
  const cfgs = Array.isArray(fleet?.configs) ? fleet.configs.filter(c => {
    if (!c || typeof c !== 'object') return false;
    const ci = familyOfRocket(c.name || c.full);
    return !!ci && ci.member === member.id;
  }) : [];
  if (cfgs.some(c => c.active === true)) return 'flying';
  if (cfgs.length && cfgs.every(c => c.active === false)) return 'retired';
  if (nextByMember && nextByMember.has(famId + '\0' + member.id)) return 'flying';
  const lastMs = typeof member.last === 'string' ? Date.parse(member.last) : NaN;
  if (Number.isFinite(lastMs) && nowMs - lastMs < ACTIVE_WINDOW_MS) return 'flying';
  return 'retired';
}

/** Detail panel data for a maker (company) entry from catalog.js. */
export function makerDetails(company, opts) {
  if (!company || typeof company !== 'object' || !company.id) return { text: '', key: null, rows: [] };
  const families = (opts && typeof opts === 'object' && Array.isArray(opts.families)) ? opts.families : [];
  const vehicles = resolveList(opts, 'vehicles', VEHICLES);
  const fleet = (opts && typeof opts === 'object' && opts.fleet && typeof opts.fleet === 'object') ? opts.fleet : null;
  const launches = (opts && typeof opts === 'object' && Array.isArray(opts.launches)) ? opts.launches : [];
  const nowMs = (opts && typeof opts === 'object' && typeof opts.now === 'number' && Number.isFinite(opts.now)) ? opts.now : Date.now();

  const text = firstTwoSentences(company.about);
  const key = { label: 'See its launches', to: company.id };

  const rows = [];
  if (typeof company.base === 'string' && company.base.trim()) {
    rows.push({ label: 'Based in', value: company.base.trim(), to: null });
  }

  const nextByMember = nextLaunchesByMember(launches, nowMs);
  const owned = rocketsOfMaker(company.id, families).map(({ famId, member }) => {
    const veh = findCatalogueVehicleForMember(member, vehicles);
    const state = rocketState(member, famId, veh, fleet, nextByMember, nowMs);
    const lastMs = typeof member.last === 'string' ? Date.parse(member.last) : -Infinity;
    const n = typeof member.n === 'number' && Number.isFinite(member.n) ? member.n : 0;
    return {
      label: member.name || member.id,
      value: state,
      to: veh ? `vehicle/${veh.id}` : null,
      flying: state === 'flying' ? 1 : 0,
      lastMs: Number.isFinite(lastMs) ? lastMs : -Infinity,
      n,
    };
  });

  owned.sort((a, b) => b.flying - a.flying || b.lastMs - a.lastMs || b.n - a.n || a.label.localeCompare(b.label));

  for (const r of owned) {
    if (rows.length >= 6) break;
    rows.push({ label: r.label, value: r.value, to: r.to });
  }

  return { text, key, rows: rows.slice(0, 6) };
}
