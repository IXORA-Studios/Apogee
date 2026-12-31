#!/usr/bin/env node
// Builds Apogee's data files into public/data/ before each deploy.
//   sats.json      every active satellite's orbit (CelesTrak GP, OMM), packed small
//   launches.json  every launch coming up (soonest 40 in full: flight plan, boosters, webcasts) plus the last few weeks' results
//   launch-history.json  how each launch's T-0 has moved, observed hour by hour (kept between runs by the Actions cache)
//   ../cal/*.ics   subscription calendars (every launch, SpaceX, Starship, China, crewed …) that move when launches move
//   stations.json  who is aboard each crewed station and what is docked (Launch Library 2)
//   fleet.json     every booster's flights and landings, and every active rocket's record (Launch Library 2, twice a day, 3 calls)
//   rocket-sizes.json  heights and diameters of retired rockets (Launch Library 2, 1 page/h until complete, then every 30 days)
//   rockets.json   rocket families and members derived from archive/ + heights from fleet.json and rocket-sizes.json (no network)
//   archive/       every finished launch since 2000, one file per company, for flight replays (one call an hour until complete)
// CelesTrak asks for at most one download per update cycle (about 2 hours), and Launch Library
// allows 15 calls an hour without a key, so this runs only in the scheduled deploy, never in a browser.
// `node scripts/fetch-data.mjs --fixture` writes made-up but realistic data for working offline.
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { packLaunch, updateHistory, FAMILIES, dur, HISTORY_VERSION, isValidHistory, isFutureHistoryVersion, sanitizeHistory, historyCount, historyUpdated, historyUpdatedMs, isHistoryNewer, mergeHistory, historyEntry } from '../src/launch/pack.mjs';
import { feedFor, eventTimes, dedupeLaunches } from '../src/launch/ics.mjs';
import { mergeArchive, summarise, fileJSON } from '../src/launch/archive-pack.mjs';
import { companyIdOf } from '../src/explore/links.js';
import { familyOfRocket } from '../src/explore/families.mjs';

const OUT = new URL('../public/data/', import.meta.url);
const UA = { 'User-Agent': 'Apogee by IXORA (github.com/IXORA-Studios/Apogee)' };
// An optional Launch Library key (repository secret LL2_TOKEN) lifts the 15-calls-an-hour cap; without one this stays well inside it.
const LLH = process.env.LL2_TOKEN ? { ...UA, Authorization: `Token ${process.env.LL2_TOKEN}` } : UA;

// Groups, in the order the app colours and lists them. First match on the name wins.
const GROUPS = [
  ['stations', /^(ISS \(ZARYA\)|CSS \(TIANHE\)|TIANGONG|ISS \(NAUKA\))/],
  ['starlink', /^STARLINK/],
  ['oneweb', /^ONEWEB/],
  ['kuiper', /^KUIPER/],
  ['gps', /^(NAVSTAR|GPS )/],
  ['galileo', /^GSAT\d|^GALILEO/],
  ['glonass', /^COSMOS.*\(GLONASS|^GLONASS/],
  ['beidou', /^BEIDOU/],
  ['science', /^(HST|HUBBLE|JWST|CHANDRA|SWIFT|FERMI|TESS|NUSTAR|XMM)/],
  ['other', /./],
];
const groupOf = n => GROUPS.findIndex(([, re]) => re.test(n));
const r = (x, d) => Number(Number(x).toFixed(d));

function packSats(omm, now = Date.now()) {
  if (!Array.isArray(omm) || !omm.length) throw new Error('an answer without data');
  const rows = [];
  for (const o of omm) {
    const name = String(o.OBJECT_NAME || '').trim();
    if (!name || !o.EPOCH) continue;
    rows.push([
      Number(o.NORAD_CAT_ID), name, String(o.OBJECT_ID || ''),
      Math.round(Date.parse(o.EPOCH + (o.EPOCH.endsWith('Z') ? '' : 'Z')) / 1000),
      r(o.MEAN_MOTION, 8), r(o.ECCENTRICITY, 7), r(o.INCLINATION, 4), r(o.RA_OF_ASC_NODE, 4),
      r(o.ARG_OF_PERICENTER, 4), r(o.MEAN_ANOMALY, 4), Number(o.BSTAR) || 0,
      Number(o.MEAN_MOTION_DOT) || 0, Number(o.MEAN_MOTION_DDOT) || 0, groupOf(name),
    ]);
  }
  rows.sort((a, b) => a[13] - b[13] || a[0] - b[0]);
  return {
    v: 1, at: new Date(now).toISOString(), src: 'CelesTrak GP (active)',
    groups: GROUPS.map(g => g[0]),
    cols: ['norad', 'name', 'cospar', 'epoch', 'mm', 'ecc', 'inc', 'raan', 'argp', 'ma', 'bstar', 'ndot', 'nddot', 'group'],
    sats: rows,
  };
}

function packStations([st, ex], now = Date.now()) {
  const crewOf = name => (ex.results || []).filter(e => e.spacestation?.name === name)
    .flatMap(e => (e.crew || []).map(c => ({ name: c.astronaut?.name, role: c.role?.role ?? null, agency: c.astronaut?.agency?.abbrev ?? c.astronaut?.agency?.name ?? null, expedition: e.name })));
  const craftOf = d => { const c = d.currently_docked; if (!c) return null; const sc = c.flight_vehicle_chaser?.spacecraft || c.flight_vehicle_target?.spacecraft || c.spacecraft; return sc ? { name: sc.name, kind: sc.spacecraft_config?.name ?? null } : (c.name ? { name: c.name, kind: null } : null); };
  return { v: 1, at: new Date(now).toISOString(), src: 'Launch Library 2 (The Space Devs)', stations: (st.results || []).map(s => ({
    id: s.id, name: s.name, crew: s.onboard_crew ?? null, expeditions: (s.active_expeditions || []).map(e => e.name),
    docked: (s.docking_location || []).map(d => ({ port: d.name, craft: craftOf(d) })).filter(d => d.craft),
    people: crewOf(s.name),
  })) };
}

const LL = 'https://ll.thespacedevs.com/2.3.0';
const num = x => (x == null || x === '' || isNaN(Number(x)) ? null : Number(x));
const name = x => (x && typeof x === 'object' ? x.name ?? null : x ?? null);

// Explore's fleet: boosters (most-flown first) and the record of every active rocket. Three calls, twice a day.
// The launchers list names each booster's rocket only in detailed mode (launcher_config).
function packFleet([ln, ...cfs], now = Date.now()) {
  const configs = cfs.flatMap(cf => (cf && Array.isArray(cf.results) ? cf.results : []));
  return { v: 1, at: new Date(now).toISOString(), src: 'Launch Library 2 (The Space Devs)',
    boosters: (ln.results || []).filter(b => b.serial_number).map(b => ({
      serial: b.serial_number, config: b.launcher_config?.name ?? b.launcher_config?.full_name ?? null, status: name(b.status),
      flights: num(b.flights), landings: num(b.successful_landings), landAttempts: num(b.attempted_landings),
      first: b.first_launch_date ?? null, last: b.last_launch_date ?? null, fastest: dur(b.fastest_turnaround), proven: b.flight_proven ?? null,
      details: b.details ? String(b.details).slice(0, 240) : null })),
    configs: configs.map(c => ({
      name: c.name ?? null, full: c.full_name ?? null, family: (c.families || []).map(f => f.name)[0] ?? null, maker: c.manufacturer?.name ?? null,
      maiden: c.maiden_flight ?? null, launches: num(c.total_launch_count), ok: num(c.successful_launches), failed: num(c.failed_launches), streak: num(c.consecutive_successful_launches),
      pending: num(c.pending_launches), landings: num(c.successful_landings), landAttempts: num(c.attempted_landings), leo: num(c.leo_capacity), gto: num(c.gto_capacity),
      height: num(c.length), diameter: num(c.diameter), reusable: c.reusable ?? null, active: c.active ?? null,
      info: c.info_url || null, wiki: c.wiki_url || null })).filter(c => c.name) };
}

const LL_CALL_LIMIT = 14;
const LL_WINDOW_MS = 60 * 60e3;
const triedMs = v => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' ? Date.parse(v) : NaN);

/** Read data/tried.json ({ stations, fleet, calls }). Missing or broken files/lists count as empty. */
export function readTried(outDir = OUT) {
  const raw = readJSON('tried.json', null, outDir);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const k of ['stations', 'fleet']) {
    if (Number.isFinite(triedMs(raw[k]))) out[k] = raw[k];
  }
  if (Array.isArray(raw.calls)) {
    const calls = raw.calls.filter(v => Number.isFinite(triedMs(v)));
    if (calls.length) out.calls = calls;
  }
  return out;
}

/** Timestamps of Launch Library calls made within the last 60 minutes. */
export function recentCalls(outDir = OUT, now = Date.now()) {
  const cur = readTried(outDir);
  if (!Array.isArray(cur.calls)) return [];
  return cur.calls.filter(v => {
    const ts = triedMs(v);
    return Number.isFinite(ts) && now - ts < LL_WINDOW_MS;
  });
}

/** How many Launch Library calls remain in the 14-calls-per-60-minutes budget. */
export function remainingCalls(outDir = OUT, now = Date.now()) {
  return Math.max(0, LL_CALL_LIMIT - recentCalls(outDir, now).length);
}

const hasRoomFor = (count, outDir = OUT, now = Date.now()) => recentCalls(outDir, now).length + count <= LL_CALL_LIMIT;

/** Record a Launch Library call before it goes out, dropping any calls older than 60 minutes. */
export function recordCall(now = Date.now(), outDir = OUT) {
  const cur = readTried(outDir);
  const calls = (Array.isArray(cur.calls) ? cur.calls : []).filter(v => {
    const ts = triedMs(v);
    return Number.isFinite(ts) && now - ts < LL_WINDOW_MS;
  });
  calls.push(new Date(now).toISOString());
  cur.calls = calls;
  if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
  writeFileSync(new URL('tried.json', outDir), JSON.stringify(cur));
  return calls;
}

/** One Launch Library call. An answer without a list is a refusal, whatever its status says: it never replaces good data. `some`: an empty list can't be true either */
async function llFetch(url, { some = false, fetchJSON = getJSON, outDir = OUT, now = Date.now() } = {}) {
  recordCall(now, outDir);
  const d = await fetchJSON(url);
  const from = Number(new URL(url).searchParams.get('offset')) || 0;
  if (!Array.isArray(d?.results) || (!d.results.length && (some || d.count > from))) throw new Error('an answer without data');
  return d;
}

/** Record when stations or fleet was last tried, written before the network request goes out. */
export function markTried(key, now = Date.now(), outDir = OUT) {
  const cur = readTried(outDir);
  if (Array.isArray(cur.calls)) {
    const kept = cur.calls.filter(v => {
      const ts = triedMs(v);
      return Number.isFinite(ts) && now - ts < LL_WINDOW_MS;
    });
    if (kept.length) cur.calls = kept;
    else delete cur.calls;
  }
  cur[key] = new Date(now).toISOString();
  mkdirSync(outDir, { recursive: true });
  writeFileSync(new URL('tried.json', outDir), JSON.stringify(cur));
  return cur;
}

export function triedWithin(key, minutes, outDir = OUT, now = Date.now()) {
  const cur = readTried(outDir);
  const ts = triedMs(cur[key]);
  return Number.isFinite(ts) && now - ts < minutes * 60e3;
}

/** Fetch stations and active expeditions into stations.json, recording tried.stations before requesting. */
export async function fetchStations({ outDir = OUT, fetchJSON = getJSON, llUrl = LL, restoreFile, now = Date.now() } = {}) {
  if (!hasRoomFor(2, outDir, now)) {
    console.log('stations.json: skipped (Launch Library hourly call limit reached; kept last file)');
    return null;
  }
  markTried('stations', now, outDir);
  const urls = [
    `${llUrl}/space_stations/?status=1&mode=detailed`,
    `${llUrl}/expeditions/?is_active=true&mode=detailed&limit=20`,
  ];
  try {
    const res = await Promise.all(urls.map(u => llFetch(u, { some: true, fetchJSON, outDir, now })));
    const data = packStations(res, now);
    mkdirSync(outDir, { recursive: true });
    writeFileSync(new URL('stations.json', outDir), JSON.stringify(data));
    console.log('stations.json: ok');
    return data;
  } catch (e) {
    console.warn(`stations.json: ${e.message}${existsSync(new URL('stations.json', outDir)) ? ' (kept the last file)' : ''}`);
    if (!existsSync(new URL('stations.json', outDir)) && restoreFile) await restoreFile('stations.json');
    return null;
  }
}

/**
 * Fetch boosters plus both pages of active launcher configurations (up to 200) for fleet.json.
 * Records tried.fleet before requesting. Never writes half a list: if any page fails, keeps the last good fleet.json.
 * Warns if count > 200 without looping.
 */
export async function fetchFleet({ outDir = OUT, fetchJSON = getJSON, llUrl = LL, restoreFile, now = Date.now() } = {}) {
  if (!hasRoomFor(3, outDir, now)) {
    console.log('fleet.json: skipped (Launch Library hourly call limit reached; kept last file)');
    return null;
  }
  markTried('fleet', now, outDir);
  const urls = [
    `${llUrl}/launchers/?is_placeholder=false&ordering=-flights&limit=100&mode=detailed`,
    `${llUrl}/launcher_configurations/?active=true&limit=100&mode=detailed`,
    `${llUrl}/launcher_configurations/?active=true&limit=100&offset=100&mode=detailed`,
  ];
  try {
    const [ln, cf1, cf2] = await Promise.all(urls.map((u, i) => llFetch(u, { some: i < 2, fetchJSON, outDir, now })));
    const total = Math.max(num(cf1?.count) ?? 0, num(cf2?.count) ?? 0);
    if (total > 200) console.warn(`fleet.json: ${total} active launcher configurations (over 200); only the first 200 are fetched`);
    const data = packFleet([ln, cf1, cf2], now);
    mkdirSync(outDir, { recursive: true });
    writeFileSync(new URL('fleet.json', outDir), JSON.stringify(data));
    console.log(`fleet.json: ok (${data.configs.length} active configs)`);
    return data;
  } catch (e) {
    console.warn(`fleet.json: ${e.message}${existsSync(new URL('fleet.json', outDir)) ? ' (kept the last file)' : ''}`);
    if (!existsSync(new URL('fleet.json', outDir)) && restoreFile) await restoreFile('fleet.json');
    return null;
  }
}

const SIZES_PAGE_MS = 55 * 60e3;
const SIZES_REFRESH_MS = 30 * 86400e3;
const isValidRocketSizes = d => !!(d && typeof d === 'object' && !Array.isArray(d) && d.sizes && typeof d.sizes === 'object' && !Array.isArray(d.sizes));

/**
 * Fetch at most one page (100 entries) an hour of retired rockets (active=false) into data/rocket-sizes.json.
 * Runs only when skip is false (neither stations.json nor fleet.json fetched), until all pages are in (next: null),
 * then refreshes again after 30 days. Keeps previously fetched pages on failure and omits rockets without a length.
 */
export async function fetchRocketSizes({ outDir = OUT, fetchJSON = getJSON, llUrl = LL, now = Date.now(), fetchedStations = false, fetchedFleet = false, skip = false } = {}) {
  const local = readJSON('rocket-sizes.json', null, outDir);
  const existing = isValidRocketSizes(local) ? local : null;
  if (skip || fetchedStations || fetchedFleet) return existing;

  let offset = 0;
  if (existing) {
    const atMs = Date.parse(existing.at || '');
    if (existing.next === null) {
      if (Number.isFinite(atMs) && now - atMs < SIZES_REFRESH_MS) return existing;
      offset = 0;
    } else if (typeof existing.next === 'number' && Number.isInteger(existing.next) && existing.next >= 0) {
      if (Number.isFinite(atMs) && now - atMs < SIZES_PAGE_MS) return existing;
      offset = existing.next;
    }
  }

  if (!hasRoomFor(1, outDir, now)) {
    console.log('rocket-sizes.json: skipped (Launch Library hourly call limit reached; kept last file)');
    return existing;
  }

  try {
    const pg = await llFetch(`${llUrl}/launcher_configurations/?active=false&limit=100&offset=${offset}&mode=detailed`, { some: !offset, fetchJSON, outDir, now });
    const results = Array.isArray(pg?.results) ? pg.results : [];
    const sizes = existing ? { ...existing.sizes } : {};
    for (const c of results) {
      const nm = typeof c?.name === 'string' ? c.name.trim() : '';
      const h = num(c?.length);
      if (!nm || !(typeof h === 'number' && Number.isFinite(h) && h > 0)) continue;
      const d = num(c?.diameter);
      const entry = { h };
      if (typeof d === 'number' && Number.isFinite(d) && d > 0) entry.d = d;
      sizes[nm] = entry;
    }
    const count = num(pg?.count);
    const done = pg?.next === null || results.length < 100 || (count != null && offset + results.length >= count);
    const next = done ? null : offset + results.length;
    const out = { v: 1, at: new Date(now).toISOString(), next, sizes };
    mkdirSync(outDir, { recursive: true });
    writeFileSync(new URL('rocket-sizes.json', outDir), JSON.stringify(out));
    console.log(`rocket-sizes.json: ${Object.keys(sizes).length} rockets (${next === null ? 'complete' : 'next offset ' + next})`);
    return out;
  } catch (e) {
    console.warn(`rocket-sizes.json: ${e.message} (kept what was there)`);
    return existing;
  }
}
const readJSON = (file, dflt, dir = OUT) => { try { return JSON.parse(readFileSync(new URL(file, dir))); } catch { return dflt; } };

function isNotFoundError(e) {
  if (!e) return false;
  if (e.status === 404 || e.statusCode === 404) return true;
  return typeof e.message === 'string' && /^404\b/.test(e.message.trim());
}

/**
 * Fetch a file from the live site when restoring a missing cache.
 * Distinguishes 404 ("the site has none") from any other error (retry twice, then throw so the run fails).
 */
async function fetchSiteJSON(url, { fetchJSON = getJSON, retries = 2, retryDelayMs = 1000 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const data = await fetchJSON(url);
      return { found: true, data };
    } catch (e) {
      if (isNotFoundError(e)) return { found: false, data: null };
      lastErr = e;
      if (attempt < retries && retryDelayMs > 0) await new Promise(r => setTimeout(r, retryDelayMs));
    }
  }
  throw lastErr;
}

/** Save launch-history.json safely: versioned ({ v, updated, ... }) and never overwriting newer history with older or empty history. */
export function saveHistory(nextHist, { outDir = OUT } = {}) {
  const existing = readJSON('launch-history.json', null, outDir);
  if (isFutureHistoryVersion(existing)) {
    throw new Error(`launch-history.json: refusing to overwrite future version v=${existing.v} (known: ${HISTORY_VERSION})`);
  }
  if (isFutureHistoryVersion(nextHist)) {
    throw new Error(`launch-history.json: refusing to write unsupported future version v=${nextHist.v} (known: ${HISTORY_VERSION})`);
  }
  if (isValidHistory(existing) && historyCount(existing) > 0 && !isHistoryNewer(nextHist, existing)) {
    return existing;
  }
  const clean = isValidHistory(nextHist) ? sanitizeHistory(nextHist) : { v: HISTORY_VERSION, updated: '' };
  const out = { ...clean, v: HISTORY_VERSION, updated: historyUpdated(clean) || clean.updated || '' };
  mkdirSync(outDir, { recursive: true });
  writeFileSync(new URL('launch-history.json', outDir), JSON.stringify(out));
  return out;
}

/**
 * Restore launch-history.json from the deployed site whenever the cached copy is missing, corrupt, empty or older,
 * following the archive's restore pattern. Never replaces newer local history with an older or empty remote copy.
 * When missing locally: a 404 starts fresh; any other error retries twice and fails the run so the last good deploy stays up.
 */
export async function restoreHistory({ outDir = OUT, fetchJSON = getJSON, siteUrl = DATA_SITE, fixture = false, retryDelayMs = 1000 } = {}) {
  const local = readJSON('launch-history.json', null, outDir);
  if (isFutureHistoryVersion(local)) {
    throw new Error(`launch-history.json: unsupported future version v=${local.v} (known: ${HISTORY_VERSION})`);
  }
  const localValid = isValidHistory(local) && historyCount(local) > 0;
  if (fixture) return localValid ? sanitizeHistory(local) : { v: HISTORY_VERSION, updated: '' };

  if (!localValid) {
    const res = await fetchSiteJSON(siteUrl + 'launch-history.json', { fetchJSON, retries: 2, retryDelayMs });
    if (!res.found) {
      console.log('launch-history.json: none on site (404), starting fresh');
      return { v: HISTORY_VERSION, updated: '' };
    }
    const remote = res.data;
    if (isFutureHistoryVersion(remote)) {
      throw new Error(`launch-history.json: site copy has unsupported future version v=${remote.v} (known: ${HISTORY_VERSION})`);
    }
    if (!isValidHistory(remote)) {
      throw new Error('launch-history.json: site copy is malformed');
    }
    if (historyCount(remote) === 0) return { v: HISTORY_VERSION, updated: '' };
    const restored = mergeHistory({}, remote);
    saveHistory(restored, { outDir });
    console.log(`launch-history.json: restored ${historyCount(restored)} launches from the site (from ${restored.updated || 'unknown time'})`);
    return restored;
  }

  let remote = null;
  try { remote = await fetchJSON(siteUrl + 'launch-history.json'); }
  catch { /* already have a valid local copy */ }
  if (isFutureHistoryVersion(remote)) {
    throw new Error(`launch-history.json: site copy has unsupported future version v=${remote.v} (known: ${HISTORY_VERSION})`);
  }
  const remoteValid = isValidHistory(remote) && historyCount(remote) > 0;
  if (remoteValid && historyUpdatedMs(remote) > historyUpdatedMs(local)) {
    const merged = mergeHistory(local, remote);
    saveHistory(merged, { outDir });
    console.log(`launch-history.json: restored newer history from the site (${merged.updated})`);
    return merged;
  }
  return sanitizeHistory(local);
}

// The soonest 40 in full with every run (1 call): they are what moves. The next 100 in brief and the last 30 in full once
// an hour (1 call each); the last 30 sooner, every 15 minutes, while a launch that has just gone up has no result yet.
// In between, and when the 60-minute call budget is tight, those two come from the last good launches.json.
// When 0 calls remain, or the file is only a few minutes old (a merge right after a scheduled run), it stays as it is.
const LAUNCHES_MIN = 8, REST_MIN = 55, RESULT_MIN = 15, JUST_FLOWN_MS = 3 * 3600e3;
const sinceMin = (at, now) => { const ms = Date.parse(at || ''); return Number.isFinite(ms) ? (now - ms) / 60e3 : Infinity; };
/** launches of the last three hours that have no result yet */
export function justFlown(d, now = Date.now()) {
  const done = new Set((Array.isArray(d?.recent) ? d.recent : []).filter(l => /Success|Failure/.test(l?.status || '')).map(l => l.id));
  return [...(Array.isArray(d?.launches) ? d.launches : []), ...(Array.isArray(d?.recent) ? d.recent : [])].filter(l => { const t = now - Date.parse(l?.net || ''); return t >= 0 && t < JUST_FLOWN_MS && !done.has(l.id); });
}
export async function launches({ outDir = OUT, fetchJSON = getJSON, llUrl = LL, siteUrl = DATA_SITE, restoreFile = restore, now = Date.now(), retryDelayMs = 1000 } = {}) {
  const room = remainingCalls(outDir, now);
  if (room < 1) {
    console.log('launches.json: skipped (Launch Library hourly call limit reached; kept last file)');
    if (!existsSync(new URL('launches.json', outDir)) && restoreFile) await restoreFile('launches.json');
    return false;
  }
  const prevRaw = readJSON('launches.json', null, outDir);
  const prevFile = prevRaw && typeof prevRaw === 'object' && prevRaw.src !== 'fixture' ? prevRaw : null;
  const age = sinceMin(prevFile?.at, now);
  if (age >= 0 && age < LAUNCHES_MIN) { console.log('launches.json: only minutes old, skipped'); return []; }
  const at = new Date(now).toISOString();
  const baseHist = await restoreHistory({ outDir, fetchJSON, siteUrl, retryDelayMs });
  const flown = justFlown(prevFile, now);
  const wantLater = room >= 3 && sinceMin(prevFile?.laterAt, now) >= REST_MIN;
  const wantRecent = room >= 3 && sinceMin(prevFile?.recentAt, now) >= (flown.length ? RESULT_MIN : REST_MIN);
  let up, more = { results: [] }, prev = { results: [] };
  try { up = await llFetch(`${llUrl}/launches/upcoming/?limit=40&mode=detailed`, { some: true, fetchJSON, outDir, now }); } catch (e) {
    console.warn(`launches.json: ${e.message}${existsSync(new URL('launches.json', outDir)) ? ' (kept the last file)' : ''}`);
    if (!existsSync(new URL('launches.json', outDir)) && restoreFile) await restoreFile('launches.json');
    return false;
  }
  const upPacked = (up.results || []).map(packLaunch);
  // what the last file knew: launches after the soonest 40 (an earlier one that is missing there was moved or taken off),
  // and one that has just gone up, until its result is in
  const last = upPacked.reduce((m, l) => Math.max(m, Date.parse(l.net) || 0), 0), keep = new Set(flown.map(l => l.id));
  let laterPacked = (Array.isArray(prevFile?.launches) ? prevFile.launches : []).filter(l => Date.parse(l.net) >= last || keep.has(l.id));
  let recent = Array.isArray(prevFile?.recent) ? prevFile.recent : [];
  let laterAt = prevFile?.laterAt, recentAt = prevFile?.recentAt, fetched = [];
  if (wantLater) {
    try { more = await llFetch(`${llUrl}/launches/upcoming/?limit=100&offset=40&mode=normal`, { fetchJSON, outDir, now }); laterPacked = [...(more.results || []).map(packLaunch), ...laterPacked.filter(l => keep.has(l.id))]; laterAt = at; } catch (e) { console.warn(`launches (later): ${e.message} (kept the last ones)`); }
  }
  if (wantRecent) {
    try { prev = await llFetch(`${llUrl}/launches/previous/?limit=30&mode=detailed`, { some: true, fetchJSON, outDir, now }); fetched = recent = (prev.results || []).map(packLaunch); recentAt = at; } catch (e) { console.warn(`launches (recent): ${e.message} (kept the last ones)`); }
  }
  const has = new Set(recent.map(l => l.id));   // a launch stands in one of the two lists, never in both
  writeLaunches(at, [...upPacked, ...laterPacked].filter(l => !has.has(l.id)), recent, 'Launch Library 2 (The Space Devs)', baseHist, { outDir, laterAt, recentAt });
  return fetched;
}

// The archive grows backwards a page (100 launches) an hour until it reaches 2000; after that it costs no calls at all,
// because every run's recent results (already fetched above) are merged in. If the Actions cache ever loses it, the
// copy on the live site is taken back first, so the backfill never starts over.
const ARCHIVE_FROM = '2000-01-01T00:00:00Z', SITE = 'https://ixora-studios.github.io/Apogee/data/archive/';
const isValidArchiveIdx = d => !!(d && typeof d === 'object' && !Array.isArray(d) && d.cos && typeof d.cos === 'object' && !Array.isArray(d.cos));
const isValidArchiveFile = d => !!(d && typeof d === 'object' && !Array.isArray(d) && Array.isArray(d.L));

export async function archive(recent, fixture = false, { outDir = OUT, fetchJSON = getJSON, siteUrl = SITE, llUrl = LL, retryDelayMs = 1000, now = Date.now(), allowPage = true } = {}) {
  let idx = readJSON('archive/index.json', null, outDir);
  if (!isValidArchiveIdx(idx)) idx = null;
  const files = {};
  const restoredCos = new Set();

  if (!idx && !fixture) { // lost: take the deployed copy back (404 -> start fresh; anything else -> retry twice then fail)
    const res = await fetchSiteJSON(siteUrl + 'index.json', { fetchJSON, retries: 2, retryDelayMs });
    if (!res.found) {
      console.log('archive: none on site (404), starting fresh');
    } else {
      if (!isValidArchiveIdx(res.data)) throw new Error('archive: malformed index.json from site');
      idx = res.data;
    }
  }
  idx = idx || { v: 1, cursor: null, done: false, pageAt: null, cos: {} };

  for (const co of Object.keys(idx.cos)) {
    const localCo = readJSON(`archive/${co}.json`, null, outDir);
    if (isValidArchiveFile(localCo)) {
      files[co] = localCo;
    } else if (fixture) {
      files[co] = { v: 1, co, tl: [], L: [] };
    } else {
      const res = await fetchSiteJSON(siteUrl + co + '.json', { fetchJSON, retries: 2, retryDelayMs });
      if (!res.found) throw new Error(`archive: company file ${co}.json listed in index returned 404`);
      if (!isValidArchiveFile(res.data)) throw new Error(`archive: malformed company file ${co}.json from site`);
      files[co] = res.data;
      restoredCos.add(co);
    }
  }
  if (restoredCos.size) console.log(`archive: restored ${restoredCos.size} files from the site`);

  const touched = mergeArchive(files, recent || [], companyIdOf);
  if (!fixture && !idx.done && !(idx.pageAt && now - Date.parse(idx.pageAt) < 55 * 60e3)) {
    if (!allowPage || !hasRoomFor(1, outDir, now)) {
      console.log('archive: backfill page skipped (Launch Library hourly call limit reached; kept last file)');
    } else {
      const before = idx.cursor || new Date(now).toISOString();
      try {
        const pg = await llFetch(`${llUrl}/launches/previous/?mode=detailed&limit=100&ordering=-net&net__lt=${encodeURIComponent(before)}&net__gte=${ARCHIVE_FROM}`, { fetchJSON, outDir, now });
        const packed = (pg.results || []).map(packLaunch);
        mergeArchive(files, packed, companyIdOf).forEach(c => touched.add(c));
        idx.pageAt = new Date(now).toISOString();
        if (packed.length) idx.cursor = packed.reduce((m, l) => (Date.parse(l.net) < Date.parse(m) ? l.net : m), before);
        if (packed.length < 100 && (pg.count == null ? packed.length : pg.count <= packed.length)) idx.done = true;   // an empty page is the end only when the source says there is nothing left
        console.log(`archive: page of ${packed.length} back to ${idx.cursor}${idx.done ? ' (complete)' : ''}`);
      } catch (e) { console.warn(`archive: ${e.message} (kept what was there)`); }
    }
  }

  const dir = new URL('archive/', outDir);
  mkdirSync(dir, { recursive: true });
  for (const co of new Set([...restoredCos, ...touched])) {
    writeFileSync(new URL(`${co}.json`, dir), fileJSON(files[co]));
    if (touched.has(co)) idx.cos[co] = summarise(files[co]);
  }
  idx.at = new Date(now).toISOString();
  writeFileSync(new URL('index.json', dir), JSON.stringify(idx));
  console.log(`archive: ${Object.values(idx.cos).reduce((n, c) => n + c.n, 0)} launches in ${Object.keys(idx.cos).length} files (${touched.size} updated)`);
}

/** Set `incMeasured` on each recent launch whose designator already has catalogued objects in sats.json. */
export function attachMeasuredOrbits(recent, satsData) {
  if (!Array.isArray(recent) || !satsData || satsData.src === 'fixture' || !Array.isArray(satsData.sats) || !Array.isArray(satsData.cols)) return recent;
  const ci = satsData.cols.indexOf('cospar'), ii = satsData.cols.indexOf('inc');
  if (ci < 0 || ii < 0) return recent;
  for (const l of recent) {
    if (!l || typeof l.desig !== 'string') continue;
    const d = l.desig.trim();
    if (!d) continue;
    const incs = [];
    for (const row of satsData.sats) {
      if (!Array.isArray(row)) continue;
      const id = typeof row[ci] === 'string' ? row[ci].trim() : '';
      if (!id.startsWith(d) || !/^[A-Za-z]+$/.test(id.slice(d.length))) continue;
      const inc = row[ii];
      if (typeof inc === 'number' && Number.isFinite(inc)) incs.push(inc);
    }
    if (!incs.length) continue;
    incs.sort((a, b) => a - b);
    const mid = incs.length >> 1;
    const med = incs.length % 2 ? incs[mid] : (incs[mid - 1] + incs[mid]) / 2;
    l.incMeasured = Math.round(med * 10) / 10;
  }
  return recent;
}

/** Write data/sat-counts.json from the sats.json on disk (no network). Returns null without writing if missing or invalid. */
export function writeSatCounts({ outDir = OUT } = {}) {
  const d = readJSON('sats.json', null, outDir);
  if (!d || typeof d !== 'object' || Array.isArray(d) || typeof d.at !== 'string' || !d.at || !Array.isArray(d.groups) || !d.groups.length || !Array.isArray(d.sats)) {
    return null;
  }
  const gi = Array.isArray(d.cols) ? d.cols.indexOf('group') : 13;
  if (gi < 0) return null;
  const counts = {};
  for (const g of d.groups) {
    if (typeof g !== 'string' || !g) return null;
    counts[g] = 0;
  }
  for (const row of d.sats) {
    if (!Array.isArray(row) || row.length <= gi) return null;
    const g = row[gi];
    if (!Number.isInteger(g) || g < 0 || g >= d.groups.length) return null;
    counts[d.groups[g]]++;
  }
  const out = { v: 1, at: d.at };
  if (typeof d.src === 'string' && d.src) out.src = d.src;
  out.counts = counts;
  mkdirSync(outDir, { recursive: true });
  writeFileSync(new URL('sat-counts.json', outDir), JSON.stringify(out));
  console.log(`sat-counts.json: ${d.sats.length} satellites across ${d.groups.length} groups`);
  return out;
}

/** Write data/rockets.json from the archive files already on disk (heights and diameters from fleet.json first, then rocket-sizes.json). No network; never throws. */
export function writeRockets({ outDir = OUT } = {}) {
  let idx;
  try {
    idx = JSON.parse(readFileSync(new URL('archive/index.json', outDir), 'utf8'));
  } catch (e) {
    console.warn(`rockets.json: archive/index.json missing or unreadable (${e.message}), kept last file`);
    return null;
  }
  if (!isValidArchiveIdx(idx)) {
    console.warn('rockets.json: archive/index.json is invalid, kept last file');
    return null;
  }

  const cos = Object.keys(idx.cos);
  const coFiles = [];
  for (const co of cos) {
    let f;
    try {
      f = JSON.parse(readFileSync(new URL(`archive/${co}.json`, outDir), 'utf8'));
    } catch (e) {
      console.warn(`rockets.json: archive/${co}.json missing or unreadable (${e.message}), kept last file`);
      return null;
    }
    if (!isValidArchiveFile(f)) {
      console.warn(`rockets.json: archive/${co}.json is invalid, kept last file`);
      return null;
    }
    coFiles.push([co, f]);
  }

  // Optional heights and diameters (in metres): fleet.json first, then rocket-sizes.json as fallback
  const posNum = x => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : null);
  const heightBest = new Map();
  const fleet = readJSON('fleet.json', null, outDir);
  for (const c of Array.isArray(fleet?.configs) ? fleet.configs : []) {
    const h = posNum(c?.height);
    if (h == null) continue;
    const info = familyOfRocket(c.name || c.full);
    if (!info) continue;
    const launches = typeof c.launches === 'number' && Number.isFinite(c.launches) ? c.launches : -1;
    const exact = c.name === info.memberName ? 1 : 0;
    const prev = heightBest.get(info.member);
    if (!prev || launches > prev.launches || (launches === prev.launches && (exact > prev.exact || (exact === prev.exact && h > prev.h)))) {
      heightBest.set(info.member, { h, d: posNum(c.diameter), launches, exact });
    }
  }
  const retiredByMember = new Map();
  const sizesDoc = readJSON('rocket-sizes.json', null, outDir);
  if (isValidRocketSizes(sizesDoc)) {
    for (const [rkName, rec] of Object.entries(sizesDoc.sizes)) {
      const h = posNum(rec?.h);
      if (h == null) continue;
      const info = familyOfRocket(rkName);
      if (!info) continue;
      let list = retiredByMember.get(info.member);
      if (!list) { list = []; retiredByMember.set(info.member, list); }
      list.push({ name: rkName, h, d: posNum(rec?.d) });
    }
  }

  const famMap = new Map();
  for (const [co, f] of coFiles) {
    for (const r of f.L) {
      if (!Array.isArray(r)) continue;
      const ts = r[1];
      const rk = typeof r[3] === 'string' ? r[3].trim() : '';
      if (!rk || typeof ts !== 'number' || !Number.isFinite(ts)) continue;
      const info = familyOfRocket(rk);
      if (!info) continue;

      let fam = famMap.get(info.family);
      if (!fam) {
        fam = { id: info.family, name: info.familyName, coCounts: new Map(), members: new Map(), lastSec: -Infinity, totalN: 0 };
        famMap.set(info.family, fam);
      }
      fam.coCounts.set(co, (fam.coCounts.get(co) || 0) + 1);
      fam.totalN++;
      if (ts > fam.lastSec) fam.lastSec = ts;

      let mem = fam.members.get(info.member);
      if (!mem) {
        mem = { id: info.member, name: info.memberName, firstSec: ts, lastSec: ts, n: 0, names: new Set() };
        fam.members.set(info.member, mem);
      }
      mem.n++;
      if (ts < mem.firstSec) mem.firstSec = ts;
      if (ts > mem.lastSec) mem.lastSec = ts;
      mem.names.add(rk);
    }
  }

  let memberCount = 0;
  const families = [...famMap.values()]
    .sort((a, b) => b.lastSec - a.lastSec || b.totalN - a.totalN || a.id.localeCompare(b.id))
    .map(fam => {
      const members = [...fam.members.values()]
        .sort((a, b) => a.firstSec - b.firstSec || a.id.localeCompare(b.id))
        .map(m => {
          memberCount++;
          const out = {
            id: m.id,
            name: m.name,
            first: new Date(m.firstSec * 1000).getUTCFullYear(),
            last: new Date(m.lastSec * 1000).toISOString().replace(/\.000Z$/, 'Z'),
            n: m.n,
            names: [...m.names].sort((a, b) => a.localeCompare(b)),
          };
          const hb = heightBest.get(m.id);
          if (hb) {
            out.h = hb.h;
            if (hb.d != null) out.d = hb.d;
          } else {
            const cands = retiredByMember.get(m.id);
            if (cands && cands.length) {
              const sorted = cands.slice().sort((a, b) => {
                const aIn = m.names.has(a.name) ? 1 : 0, bIn = m.names.has(b.name) ? 1 : 0;
                if (bIn !== aIn) return bIn - aIn;
                const aEx = a.name === m.name ? 1 : 0, bEx = b.name === m.name ? 1 : 0;
                if (bEx !== aEx) return bEx - aEx;
                return b.h - a.h || a.name.localeCompare(b.name);
              });
              out.h = sorted[0].h;
              if (sorted[0].d != null) out.d = sorted[0].d;
            }
          }
          return out;
        });
      return {
        id: fam.id,
        name: fam.name,
        co: [...fam.coCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c]) => c),
        members,
      };
    });

  const out = {
    v: 1,
    at: (typeof idx.at === 'string' && idx.at) ? idx.at : new Date().toISOString(),
    families,
  };
  try {
    mkdirSync(outDir, { recursive: true });
    writeFileSync(new URL('rockets.json', outDir), JSON.stringify(out));
  } catch (e) {
    console.warn(`rockets.json: failed to write (${e.message}), kept last file`);
    return null;
  }
  console.log(`rockets.json: ${families.length} families, ${memberCount} members`);
  return out;
}

export function writeLaunches(at, upcoming, recent, src, baseHist, { outDir = OUT, laterAt, recentAt } = {}) {
  const seen = new Set(), list = upcoming.filter(l => !seen.has(l.id) && seen.add(l.id)).sort((a, b) => Date.parse(a.net) - Date.parse(b.net));
  const curHist = baseHist ?? readJSON('launch-history.json', {}, outDir);
  const hist = updateHistory(curHist, dedupeLaunches([...list, ...recent]), at);
  const year = new Date(at).getUTCFullYear(), stats = {};
  for (const l of recent) if (new Date(l.net).getUTCFullYear() === year && l.counts) { stats.orbitalYear = Math.max(stats.orbitalYear || 0, l.counts.orbitalYear || 0); }
  attachMeasuredOrbits(recent, readJSON('sats.json', null, outDir));
  saveHistory(hist, { outDir });
  mkdirSync(outDir, { recursive: true });
  writeFileSync(new URL('launches.json', outDir), JSON.stringify({ v: 2, at, laterAt, recentAt, src, launches: list, recent, stats }));
  console.log(`launches.json: ${list.length} coming, ${recent.length} recent`);
}

// Subscription calendars, rebuilt from whatever launches.json holds (so they exist even when Launch Library refused this run)
export const FEEDS = [['all', 'Every launch', 'Every orbital launch worldwide']].concat(FAMILIES.filter(f => f[0] !== 'other').map(([k, n]) => [k, n, `${n} launches`]));
export function buildFeedPool(d, hist, now = Date.now()) {
  const combined = dedupeLaunches([
    ...(d.recent || []).filter(l => now - Date.parse(l.net) < 7 * 86400e3),
    ...(d.launches || []),
  ]);
  return combined.filter(l => {
    const tm = eventTimes(l, { entry: historyEntry(hist, l.id), now });
    return !!tm && (Date.parse(l.net) < now + 120 * 86400e3 || !!tm.vague);
  });
}
function feeds() {
  const d = readJSON('launches.json', null); if (!d) return;
  const hist = readJSON('launch-history.json', {}), stamp = Date.now(), dir = new URL('../cal/', OUT); mkdirSync(dir, { recursive: true });
  const pool = buildFeedPool(d, hist, stamp);
  const index = [];
  for (const [k, name, desc] of FEEDS) {
    const ls = k === 'all' ? pool : pool.filter(l => (l.families || []).includes(k));
    writeFileSync(new URL(`${k}.ics`, dir), feedFor(`Apogee · ${name}`, `${desc}, from Apogee by IXORA. Times move; this calendar moves with them (refreshed hourly).`, ls, hist, stamp));
    index.push({ id: k, name, n: ls.filter(l => Date.parse(l.net) > Date.now()).length });
  }
  writeFileSync(new URL('index.json', dir), JSON.stringify({ at: new Date().toISOString(), feeds: index }));
  console.log(`cal: ${index.length} feeds`);
}

const fresh = (file, minutes, dir = OUT, now = Date.now()) => {
  try { return now - Date.parse(JSON.parse(readFileSync(new URL(file, dir))).at) < minutes * 60e3; } catch { return false; }
};

async function getJSON(url) {
  const res = await fetch(url, { headers: url.includes('thespacedevs.com') ? LLH : UA });
  if (!res.ok) {
    const err = new Error(`${res.status} ${res.statusText} for ${url}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

// Keep the last good file when a source refuses or fails, so a deploy never ships empty data.
async function build(file, url, pack, { outDir = OUT, fetchJSON = getJSON, restoreFile = restore, now = Date.now() } = {}) {
  try {
    const data = pack(Array.isArray(url) ? await Promise.all(url.map(u => fetchJSON(u))) : await fetchJSON(url), now);
    mkdirSync(outDir, { recursive: true });
    writeFileSync(new URL(file, outDir), JSON.stringify(data));
    console.log(`${file}: ok`);
  } catch (e) {
    console.warn(`${file}: ${e.message}${existsSync(new URL(file, outDir)) ? ' (kept the last file)' : ''}`);
    if (!existsSync(new URL(file, outDir)) && restoreFile) await restoreFile(file);
  }
}

// No file of our own (the Actions cache was lost) and the source refused: take the copy the live site is serving, which
// is real data, a little old. Never sample data: that is only ever written by --fixture, for pull requests and local work.
const DATA_SITE = 'https://ixora-studios.github.io/Apogee/data/';
async function restore(file, { outDir = OUT, fetchJSON = getJSON, siteUrl = DATA_SITE } = {}) {
  try { const d = await fetchJSON(siteUrl + file); mkdirSync(outDir, { recursive: true }); writeFileSync(new URL(file, outDir), JSON.stringify(d)); console.log(`${file}: restored the live site's copy (from ${d.at || 'unknown time'})`); return true; }
  catch (e) { console.warn(`${file}: no copy on the site either (${e.message})`); return false; }
}

async function fixture() {
  // Walker shells shaped like the real constellations, plus a few named craft; epochs are now.
  const now = Date.now() / 1000, omm = [];
  const mm = altKm => 86400 / (2 * Math.PI * Math.sqrt((6378.137 + altKm) ** 3 / 398600.4418));
  const NOR = { '1998-067A': 25544, '2021-035A': 48274, '1990-037B': 20580 };
  const add = (name, alt, inc, raan, ma, id) => omm.push({ OBJECT_NAME: name, OBJECT_ID: id || '2026-001A', NORAD_CAT_ID: NOR[id] || 40000 + omm.length, EPOCH: new Date(now * 1000).toISOString().replace('Z', ''), MEAN_MOTION: mm(alt), ECCENTRICITY: 0.0001, INCLINATION: inc, RA_OF_ASC_NODE: raan, ARG_OF_PERICENTER: 0, MEAN_ANOMALY: ma, BSTAR: 0.0001, MEAN_MOTION_DOT: 0, MEAN_MOTION_DDOT: 0 });
  add('ISS (ZARYA)', 418, 51.64, 120, 10, '1998-067A'); add('CSS (TIANHE)', 385, 41.47, 300, 200, '2021-035A'); add('HST', 515, 28.47, 40, 90, '1990-037B');
  const shell = (pre, n, planes, alt, inc) => { for (let p = 0; p < planes; p++) for (let q = 0; q < n / planes; q++) add(`${pre}-${omm.length}`, alt, inc, (p / planes) * 360, (q / (n / planes)) * 360 + p * 7); };
  shell('STARLINK', 4400, 72, 550, 53); shell('STARLINK', 3100, 28, 530, 43); shell('STARLINK', 1300, 18, 360, 97.6); shell('STARLINK', 600, 36, 570, 70);
  shell('ONEWEB', 630, 18, 1200, 87.9); shell('KUIPER', 300, 10, 630, 51.9);
  shell('NAVSTAR', 31, 6, 20200, 55); shell('GSAT0', 28, 3, 23222, 56); shell('BEIDOU', 30, 3, 21500, 55);
  shell('OBJECT', 2400, 60, 700, 98);
  writeFileSync(new URL('sats.json', OUT), JSON.stringify({ ...packSats(omm), src: 'fixture' }));   // marked, so the app labels it and a deploy refuses it
  await archive(launchFixture(), true);
  writeFileSync(new URL('stations.json', OUT), JSON.stringify({ v: 1, at: new Date().toISOString(), src: 'fixture', stations: [
    { id: 4, name: 'International Space Station', crew: 7, expeditions: ['Expedition 75'], docked: [{ port: 'Rassvet nadir', craft: { name: 'Progress MS-36', kind: 'Progress-MS' } }, { port: 'Unity nadir', craft: { name: 'Cygnus CRS NG-25', kind: 'Cygnus XL' } }, { port: 'Harmony forward', craft: { name: 'Crew Dragon Endeavour', kind: 'Crew Dragon' } }, { port: 'Rassvet', craft: { name: 'Soyuz MS-29', kind: 'Soyuz MS' } }], people: [] },
    { id: 18, name: 'Tiangong space station', crew: 6, expeditions: ['Shenzhou 23', 'Shenzhou 24'], docked: [{ port: 'Tianhe aft', craft: { name: 'Tianzhou-10', kind: 'Tianzhou' } }, { port: 'Tianhe forward', craft: { name: 'Shenzhou 24', kind: 'Shenzhou' } }], people: [] },
  ] }));
  const B = (serial, config, flights, landings, first, last, fastest, status = 'Active') => ({ serial_number: serial, launcher_config: { name: config }, status: { name: status }, flights, successful_landings: landings, attempted_landings: landings, first_launch_date: first, last_launch_date: last, fastest_turnaround: fastest, flight_proven: flights > 1 });
  const C = (name, maker, launches, ok, streak, maiden, extra = {}) => ({ name, full_name: name, manufacturer: { name: maker }, total_launch_count: launches, successful_launches: ok, failed_launches: launches - ok, consecutive_successful_launches: streak, maiden_flight: maiden, active: true, ...extra });
  writeFileSync(new URL('fleet.json', OUT), JSON.stringify(packFleet([{ results: [
    B('B1067', 'Falcon 9', 32, 32, '2021-06-04', '2026-11-29', 'P9DT3H'), B('B1071', 'Falcon 9', 30, 30, '2021-11-22', '2026-12-01', 'P21DT5H'), B('B1077', 'Falcon 9', 25, 25, '2023-06-05', '2026-12-09', 'P13DT6H'),
    B('B1080', 'Falcon 9', 23, 23, '2023-05-21', '2026-11-20', 'P10DT14H'), B('B1088', 'Falcon 9', 8, 8, '2024-11-05', '2026-11-02', 'P18DT2H'), B('B1093', 'Falcon 9', 6, 6, '2025-06-01', '2026-12-03', 'P25DT1H'),
    B('B1097', 'Falcon 9', 14, 14, '2025-02-01', '2026-11-25', 'P16DT8H'), B('B1101', 'Falcon 9', 2, 2, '2026-04-01', '2026-10-10', 'P60DT0H'),
    B('B18', 'Starship', 1, 1, '2026-09-28', '2026-09-28', null), B('B19', 'Starship', 1, 1, '2026-07-24', '2026-07-24', null), B('GS1-SN002', 'New Glenn', 2, 1, '2025-11-13', '2026-06-01', null),
  ] }, { results: [
    C('Falcon 9', 'SpaceX', 612, 609, 420, '2010-06-04', { reusable: true, successful_landings: 540, attempted_landings: 552, leo_capacity: 22800, length: 70 }),
    C('Starship', 'SpaceX', 14, 9, 5, '2023-04-20', { reusable: true, length: 123 }), C('New Glenn', 'Blue Origin', 4, 4, 4, '2025-01-16', { reusable: true, length: 98, leo_capacity: 45000 }),
    C('Long March 2D', 'China Aerospace Science and Technology Corporation', 98, 97, 60, '1992-08-09', { length: 41 }), C('Long March 3B/E', 'China Aerospace Science and Technology Corporation', 110, 108, 40, '2007-05-13'),
    C('Electron', 'Rocket Lab', 80, 75, 30, '2017-05-25', { length: 18, leo_capacity: 300 }), C('Vulcan VC4S', 'United Launch Alliance', 9, 9, 9, '2024-01-08'),
  ] }])));
  console.log(`fixture: ${omm.length} satellites`);
}

// Launch Library-shaped launches for working offline: every provider family, every status and precision, flight plans, boosters, a slip history
function launchFixture() {
  const now = Date.now(), iso = h => new Date(now + h * 3600e3).toISOString().replace(/\.\d+Z$/, 'Z');
  const P = { MIN: 'Minute', SEC: 'Second', HR: 'Hour', DAY: 'Day', MON: 'Month', QTR: 'Quarter' };
  const S = { Go: 'Go for Launch', TBC: 'To Be Confirmed', TBD: 'To Be Determined', Hold: 'On Hold', 'In Flight': 'Launch in Flight', Success: 'Launch Successful', Failure: 'Launch Failure', 'Partial Failure': 'Launch was a Partial Failure' };
  const PROV = { SpX: ['SpaceX', 'Commercial', 'US'], CASC: ['China Aerospace Science and Technology Corporation', 'Government', 'CN'], RL: ['Rocket Lab', 'Commercial', 'US'], BO: ['Blue Origin', 'Commercial', 'US'], ULA: ['United Launch Alliance', 'Commercial', 'US'], RFSA: ['Russian Federal Space Agency (ROSCOSMOS)', 'Government', 'RU'], ISRO: ['Indian Space Research Organization', 'Government', 'IN'], ASA: ['Arianespace', 'Commercial', 'FR'], JAXA: ['Japan Aerospace Exploration Agency', 'Government', 'JP'], RS: ['Relativity Space', 'Commercial', 'US'], FA: ['Firefly Aerospace', 'Commercial', 'US'], LS: ['LandSpace', 'Commercial', 'CN'], CASS: ['CAS Space', 'Commercial', 'CN'] };
  const PAD = {
    '4E': ['Space Launch Complex 4E', 34.632, -120.611, 'Vandenberg SFB, CA, USA', 'America/Los_Angeles', 'US'], '40': ['Space Launch Complex 40', 28.5618, -80.5772, 'Cape Canaveral SFS, FL, USA', 'America/New_York', 'US'],
    '39A': ['Launch Complex 39A', 28.6082, -80.6041, 'Kennedy Space Center, FL, USA', 'America/New_York', 'US'], 'OLPB': ['Orbital Launch Pad B', 25.9969, -97.1561, 'Starbase, TX, USA', 'America/Chicago', 'US'],
    'JQ': ['Launch Area 94 (SLS-2 / 603)', 40.9605, 100.298, "Jiuquan Satellite Launch Center, People's Republic of China", 'Asia/Shanghai', 'CN'], 'WC': ['Commercial LC-1', 19.5975, 110.9375, "Wenchang Space Launch Site, People's Republic of China", 'Asia/Shanghai', 'CN'],
    '1B': ['Rocket Lab Launch Complex 1B', -39.2615, 177.8649, 'Rocket Lab Launch Complex 1, Mahia Peninsula, New Zealand', 'Pacific/Auckland', 'NZ'], '36': ['Space Launch Complex 36', 28.4704, -80.5398, 'Cape Canaveral SFS, FL, USA', 'America/New_York', 'US'],
    '41': ['Space Launch Complex 41', 28.5833, -80.5830, 'Cape Canaveral SFS, FL, USA', 'America/New_York', 'US'], 'BK': ['31/6', 45.996, 63.564, 'Baikonur Cosmodrome, Republic of Kazakhstan', 'Asia/Qyzylorda', 'KZ'],
    'SH': ['First Launch Pad', 13.7337, 80.2350, 'Satish Dhawan Space Centre, India', 'Asia/Kolkata', 'IN'], 'ELA4': ['ELA-4', 5.2611, -52.7862, 'Guiana Space Centre, French Guiana', 'America/Cayenne', 'GF'],
    'TN': ['Yoshinobu Launch Complex LP-2', 30.4009, 130.975, 'Tanegashima Space Center, Japan', 'Asia/Tokyo', 'JP'], '2W': ['Space Launch Complex 2W', 34.7556, -120.6224, 'Vandenberg SFB, CA, USA', 'America/Los_Angeles', 'US'],
  };
  const F9TL = [['-PT38M', 'GO for Prop Load', 'The launch director confirms the vehicle is go to load propellant.'], ['-PT35M', 'Prop Load', 'RP-1 and stage 1 liquid oxygen loading begin.'], ['-PT16M', 'Stage 2 LOX Load', 'Second-stage liquid oxygen loading begins.'], ['-PT7M', 'Engine Chill', 'Engines chill ahead of ignition.'], ['-PT1M', 'Startup', 'The flight computer takes over the countdown; tanks pressurise.'], ['-PT45S', 'GO for Launch', 'The launch director confirms go for launch.'], ['-PT3S', 'Ignition', 'Engine ignition sequence starts.'], ['P0D', 'Liftoff', 'First upward movement.'], ['PT1M12S', 'Max-Q', 'Maximum aerodynamic pressure.'], ['PT2M27S', 'MECO', 'Main engine cutoff.'], ['PT2M30S', 'Stage Separation', 'The first and second stages separate.'], ['PT2M37S', 'SES-1', 'Second engine starts.'], ['PT3M5S', 'Fairing Separation', 'The payload fairing separates.'], ['PT6M20S', 'Entry Burn', 'The booster burns to slow for entry.'], ['PT8M3S', 'Landing Burn', 'The booster lights for landing.'], ['PT8M30S', 'Landing', 'The first stage lands.'], ['PT8M45S', 'SECO-1', 'Second engine cutoff; parking orbit.'], ['PT58M', 'Deploy', 'Payload deployment.']];
  const SSTL = [['-PT1H15M', 'Prop Load', 'Methane and oxygen loading begins on Super Heavy and Starship.'], ['-PT19M40S', 'Engine Chill', 'Raptors chill for ignition.'], ['-PT10S', 'Flight Director GO', 'The flight director verifies go for launch.'], ['-PT3S', 'Ignition', 'Super Heavy ignites its 33 Raptors.'], ['P0D', 'Liftoff', 'Excess power.'], ['PT1M2S', 'Max-Q', 'Maximum aerodynamic pressure.'], ['PT2M41S', 'Hot Staging', 'Super Heavy shuts down most engines; Starship lights and separates.'], ['PT2M55S', 'Boostback', 'The booster turns and burns back toward the launch site.'], ['PT6M30S', 'Booster Catch', 'The tower arms try to catch Super Heavy.'], ['PT8M35S', 'SECO', 'Starship engine cutoff.'], ['PT40M', 'Raptor Relight', 'An in-space Raptor relight.'], ['PT47M', 'Entry', 'Starship enters the atmosphere.'], ['PT1H5M', 'Splashdown', 'Starship flips, burns and lands in the Indian Ocean.']];
  const tl = t => t.map(([r, a, d]) => ({ relative_time: r, type: { abbrev: a, description: d } }));
  let n = 0;
  const L = (h, prov, rocket, mission, padKey, prec, status, extra = {}) => {
    const [pname, ptype, pc] = PROV[prov], pd = PAD[padKey], net = iso(h), id = `f${String(++n).padStart(3, '0')}-0000-4000-8000-` + String(1e11 + n).slice(1);
    return {
      id, slug: null, name: `${rocket} | ${mission}`, net, net_precision: { abbrev: prec, name: P[prec] }, window_start: extra.ws != null ? iso(h + extra.ws) : net, window_end: extra.we != null ? iso(h + extra.we) : net,
      status: { abbrev: status, name: S[status] }, last_updated: iso(-3), probability: extra.prob ?? null, weather_concerns: extra.weather ?? null, failreason: extra.fail ?? '',
      launch_service_provider: { name: pname, abbrev: prov, type: { name: ptype }, country: [{ alpha_2_code: pc }] },
      rocket: { configuration: { name: rocket, full_name: rocket, reusable: !!extra.reusable, total_launch_count: extra.rl ?? 40, successful_launches: (extra.rl ?? 40) - 1, failed_launches: 1, consecutive_successful_launches: 20, successful_landings: extra.reusable ? 300 : 0, maiden_flight: '2010-06-04', leo_capacity: 22800, length: 70 },
        launcher_stage: extra.booster ? [{ type: 'Core', reused: extra.booster[1] > 1, launcher_flight_number: extra.booster[1], turn_around_time: 'P21DT3H', previous_flight_date: iso(-500), launcher: { serial_number: extra.booster[0], flights: extra.booster[1] - 1, successful_landings: extra.booster[1] - 1 },
          landing: { attempt: extra.booster[2] !== 'X', success: extra.booster[4] ?? null, landing_location: { name: extra.booster[3] || '', abbrev: extra.booster[2] }, type: { name: extra.booster[2] === 'RTLS' ? 'Return to Launch Site' : 'Autonomous Spaceport Drone Ship', abbrev: extra.booster[2] === 'LZ-4' || extra.booster[2] === 'LZ-1' ? 'RTLS' : extra.booster[2] === 'Tower' ? 'Catch' : 'ASDS' }, downrange_distance: 600 } }] : [],
        spacecraft_stage: extra.craft ? [{ destination: extra.craft[2], spacecraft: { name: extra.craft[0], flights_count: 4, spacecraft_config: { name: extra.craft[1] } }, launch_crew: (extra.crew || []).map(([nm, role]) => ({ astronaut: { name: nm, agency: { abbrev: 'NASA' } }, role: { role } })) }] : [] },
      mission: { name: mission, description: extra.desc || 'Details TBD.', type: extra.type || 'Communications', orbit: { abbrev: extra.orbit || 'LEO', name: { LEO: 'Low Earth Orbit', SSO: 'Sun-Synchronous Orbit', GTO: 'Geostationary Transfer Orbit', PO: 'Polar Orbit', Sub: 'Suborbital', MEO: 'Medium Earth Orbit', TLI: 'Trans-Lunar Injection' }[extra.orbit || 'LEO'] }, agencies: (extra.cust || []).map(name => ({ name })) },
      pad: { name: pd[0], latitude: pd[1], longitude: pd[2], country: { alpha_2_code: pd[5] }, location: { name: pd[3], timezone_name: pd[4] } },
      webcast_live: !!extra.live, vid_urls: extra.vid ? [{ priority: 10, url: 'https://example.com/webcast/' + id, title: `${mission} webcast`, publisher: pname, type: { name: 'Official Webcast' }, start_time: iso(h - extra.vid / 60), live: !!extra.live }] : [],
      info_urls: [], timeline: extra.tl ? tl(extra.tl) : [], program: (extra.prog || []).map(name => ({ name })),
      updates: extra.upd ? [{ created_on: iso(-5), comment: extra.upd, created_by: 'fixture' }] : [], orbital_launch_attempt_count: 7461, orbital_launch_attempt_count_year: 288, agency_launch_attempt_count_year: 140, pad_launch_attempt_count_year: 9, pad_launch_attempt_count: 141, location_launch_attempt_count: 306, pad_turnaround: 'P2DT11H44M',
    };
  };
  const up = [
    L(-0.07, 'CASC', 'Long March 2D', 'Unknown Payload', 'JQ', 'MIN', 'In Flight', { orbit: 'SSO', upd: 'Liftoff confirmed by amateur footage.' }),
    L(0.4, 'SpX', 'Falcon 9 Block 5', 'Transporter-16', '4E', 'MIN', 'Go', { orbit: 'SSO', booster: ['B1088', 9, 'LZ-4', 'Landing Zone 4'], reusable: true, tl: F9TL, vid: 15, desc: 'A dedicated rideshare to sun-synchronous orbit with about 90 small satellites.', upd: 'Holding for a range asset; new T-0 to follow.' }),
    L(14, 'SpX', 'Falcon 9 Block 5', 'NROL-53', '4E', 'MIN', 'Go', { orbit: 'PO', booster: ['B1097', 15, 'LZ-4', 'Landing Zone 4'], reusable: true, tl: F9TL, vid: 11, cust: ['National Reconnaissance Office'], prob: 90, desc: 'A national-security launch for the NRO, part of its proliferated architecture.' }),
    L(1.7, 'CASC', 'Long March 4B', 'Unknown Payload', 'JQ', 'MIN', 'Hold', { ws: -0.1, we: 0.27, upd: 'Added launch per NOTAMs; payload and launch vehicle identities highly uncertain.' }),
    L(30, 'SpX', 'Falcon 9 Block 5', 'Starlink Group 6-90', '40', 'MIN', 'Go', { booster: ['B1080', 24, 'ASOG', 'A Shortfall of Gravitas'], reusable: true, tl: F9TL, vid: 5, ws: 0, we: 3.5, prob: 75, weather: 'Cumulus clouds, flight through precipitation', prog: ['Starlink'] }),
    L(51, 'SpX', 'Starship', 'Flight 15', 'OLPB', 'HR', 'TBC', { orbit: 'Sub', booster: ['B19', 2, 'Tower', 'Mechazilla'], reusable: true, tl: SSTL, vid: 30, ws: 0, we: 1.5, desc: 'The fifteenth Starship flight test: a booster catch, an in-space Raptor relight and a controlled splashdown in the Indian Ocean.', type: 'Test Flight', upd: 'FAA licence modification received; SpaceX targets the opening of the window.' }),
    L(70, 'LS', 'Zhuque-3', 'Demo Flight 2', 'JQ', 'HR', 'TBC', { reusable: true, booster: ['Y2', 1, 'X', ''], desc: "LandSpace's second stainless-steel Zhuque-3, again with a landing attempt." }),
    L(96, 'RFSA', 'Soyuz 2.1a', 'Progress MS-33', 'BK', 'SEC', 'Go', { craft: ['Progress MS-33', 'Progress MS', 'International Space Station'], cust: ['Russian Federal Space Agency (ROSCOSMOS)'], type: 'Resupply', desc: 'Cargo, fuel and water for the International Space Station.' }),
    L(125, 'RL', 'Electron', 'The Wisdom God Guides', '1B', 'MIN', 'Go', { orbit: 'SSO', vid: 20, desc: 'A dedicated Electron launch for a Japanese Earth-observation customer.' }),
    L(130, 'CASS', 'Kinetica-1', 'Unknown Payload', 'JQ', 'DAY', 'TBC', {}),
    L(146, 'ULA', 'Vulcan VC4S', 'USSF-87', '41', 'DAY', 'TBD', { orbit: 'GTO', cust: ['United States Space Force'] }),
    L(196, 'ISRO', 'PSLV-XL', 'PSLV-C62 / EOS-N1', 'SH', 'DAY', 'TBC', { orbit: 'SSO', desc: 'An Earth-observation satellite for ISRO.' }),
    L(220, 'BO', 'New Glenn', 'Blue Moon MK1 Pathfinder', '36', 'HR', 'TBC', { orbit: 'TLI', booster: ['GS1-SN003', 2, 'LPV1', 'Landing Platform Vessel 1 (Jacklyn)'], reusable: true, vid: 20, prog: ['Artemis'], cust: ['National Aeronautics and Space Administration'], desc: "Blue Origin's first Blue Moon lander, a pathfinder for the Artemis lander.", type: 'Planetary Science' }),
    L(290, 'SpX', 'Falcon 9 Block 5', 'Crew-12', '39A', 'HR', 'TBC', { booster: ['B1101', 3, 'LZ-1', 'Landing Zone 1'], reusable: true, tl: F9TL, craft: ['Crew Dragon Endeavour', 'Crew Dragon', 'International Space Station'], crew: [['Commander (NASA)', 'Commander'], ['Pilot (NASA)', 'Pilot'], ['Mission Specialist (ESA)', 'Mission Specialist'], ['Mission Specialist (Roscosmos)', 'Mission Specialist']], type: 'Human Exploration', cust: ['National Aeronautics and Space Administration'], prog: ['Commercial Crew Program'], desc: 'The twelfth crew rotation to the International Space Station.' }),
    L(360, 'JAXA', 'H3-22', 'HTV-X2', 'TN', 'MON', 'TBD', { type: 'Resupply', desc: 'Cargo to the International Space Station.' }),
    L(430, 'ASA', 'Ariane 64', 'Kuiper (Amazon) KA-02', 'ELA4', 'DAY', 'TBD', { cust: ['Amazon'] }),
    L(530, 'FA', 'Alpha', 'FLTA007', '2W', 'DAY', 'TBC', { orbit: 'SSO' }),
    L(1500, 'RS', 'Terran R', 'Maiden Flight', '36', 'QTR', 'TBD', { type: 'Test Flight', reusable: true }),
  ];
  const prev = [
    L(-26, 'SpX', 'Falcon 9 Block 5', 'Starlink Group 10-28', '40', 'SEC', 'Success', { booster: ['B1077', 25, 'JRTI', 'Just Read the Instructions', true], reusable: true, prog: ['Starlink'] }),
    L(-50, 'CASC', 'Long March 3B/E', 'Beidou-3 G9', 'WC', 'MIN', 'Success', { orbit: 'GTO' }),
    L(-75, 'RL', 'Electron', 'Owl for One, Fun for All', '1B', 'MIN', 'Success', { orbit: 'SSO' }),
    L(-120, 'SpX', 'Starship', 'Flight 14', 'OLPB', 'MIN', 'Success', { orbit: 'Sub', booster: ['B18', 2, 'Tower', 'Mechazilla', true], reusable: true, type: 'Test Flight' }),
    L(-170, 'LS', 'Zhuque-2E', 'Unknown Payload', 'JQ', 'MIN', 'Failure', { fail: 'The second stage vernier engines shut down early; the payload did not reach orbit.' }),
    L(-200, 'SpX', 'Falcon 9 Block 5', 'SDA Tranche 2 Transport Layer C', '4E', 'SEC', 'Success', { booster: ['B1093', 6, 'OCISLY', 'Of Course I Still Love You', false], reusable: true }),
    L(-260, 'ISRO', 'GSLV Mk II', 'NVS-03', 'SH', 'MIN', 'Partial Failure', { orbit: 'GTO', fail: 'The satellite reached a lower orbit than planned.' }),
  ];
  const at = new Date().toISOString(), starship = up[5];
  // a slip history for Starship and NROL-53, as if watched over two weeks
  const hist = { v: HISTORY_VERSION, updated: at }; const past = (d, h, prec, st) => [new Date(now - d * 86400e3).toISOString(), iso(h), prec, st];
  hist[starship.id] = { first: iso(-120), seen: [past(14, -120, 'DAY', 'TBD'), past(10, -48, 'DAY', 'TBD'), past(6, 3, 'HR', 'TBC'), past(2, 27, 'HR', 'TBC')], lastSeen: at, seq: 3 };
  hist[up[2].id] = { first: iso(-10), seen: [past(5, -10, 'MIN', 'Go')], lastSeen: at, seq: 0 };
  writeFileSync(new URL('launch-history.json', OUT), JSON.stringify(hist));
  writeLaunches(at, up.map(packLaunch), prev.map(packLaunch), 'fixture', hist);
  // older flights, for the archive and its replays: one with a published flight plan, the rest on typical profiles
  const older = [
    L(-900, 'SpX', 'Falcon 9 Block 5', 'Starlink Group 12-7', '40', 'SEC', 'Success', { booster: ['B1080', 21, 'ASOG', 'A Shortfall of Gravitas', true], reusable: true, tl: F9TL, prog: ['Starlink'] }),
    L(-2600, 'SpX', 'Falcon 9 Block 5', 'Crew-11', '39A', 'SEC', 'Success', { booster: ['B1094', 3, 'LZ-1', 'Landing Zone 1', true], reusable: true, craft: ['Crew Dragon Endeavour', 'Crew Dragon', 'International Space Station'] }),
    L(-5200, 'SpX', 'Falcon Heavy', 'USSF-52', '39A', 'SEC', 'Success', { orbit: 'GTO', booster: ['B1064', 6, 'LZ-1', 'Landing Zone 1', true], reusable: true }),
    L(-7000, 'SpX', 'Falcon 9 Block 5', 'Nusantara Lima', '40', 'SEC', 'Success', { orbit: 'GTO', booster: ['B1076', 22, 'X'], reusable: true }),
    L(-3100, 'SpX', 'Starship', 'Flight 12', 'OLPB', 'SEC', 'Success', { orbit: 'Sub', booster: ['B17', 1, 'Tower', 'Mechazilla', true], reusable: true, tl: SSTL, type: 'Test Flight' }),
    L(-4000, 'RL', 'Electron', 'The Lightning God Reigns', '1B', 'MIN', 'Success', { orbit: 'SSO' }),
    L(-6100, 'ULA', 'Vulcan VC4S', 'USSF-106', '41', 'MIN', 'Success', { orbit: 'GSO' }),
  ];
  return [...prev, ...older].map(packLaunch);
}

/**
 * One data run: every 10 minutes when the relay's clock starts it (relay/worker.js), about four times a day by GitHub's own
 * schedule as a fallback, and with every merge to main.
 * Launch Library real-call budget (cap 15/h; enforced at 14 calls in any sliding 60 minutes via data/tried.json "calls"):
 * Priority order when budget is tight (lowest priority dropped first):
 *   1. launches      1 call every run (soonest 40), plus next 100 and last 30 once an hour (last 30 every 15 min after a liftoff)
 *   2. stations      2 calls once an hour (55 min after success or failure via data/tried.json)
 *   3. fleet         3 calls twice a day (715 min after success, 175 min after failure via data/tried.json); never right after a liftoff
 *   4. archive       1 backfill page an hour until complete (merging recent results costs 0 calls)
 *   5. rocket-sizes  at most 1 call/h (retired configs), ONLY in a run that tried neither stations nor fleet,
 *                    neither within 55 min after a fleet attempt (success or failure) nor within 55 min before one
 */
export async function runScheduled({ outDir = OUT, fetchJSON = getJSON, now = Date.now(), llUrl = LL, siteUrl = DATA_SITE, archiveSiteUrl = SITE, retryDelayMs = 1000, includeSats = true } = {}) {
  mkdirSync(outDir, { recursive: true });
  const restoreFile = file => restore(file, { outDir, fetchJSON, siteUrl });
  if (includeSats) {
    // CelesTrak updates about every 2 hours and refuses a second download inside that window (does not count toward Launch Library)
    if (fresh('sats.json', 115, outDir, now)) console.log('sats.json: still fresh, skipped');
    else await build('sats.json', 'https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=json', packSats, { outDir, fetchJSON, restoreFile, now });
  }

  // the list of calls is lost with the cache: take the live site's, or this hour's calls would be made twice. Only the calls: when
  // stations and rockets were last tried belongs to files that are gone too. If the site can't say, assume most of the hour is spent
  if (!readTried(outDir).calls?.length) {
    const own = readTried(outDir); let calls = [];
    try { const r = await fetchSiteJSON(siteUrl + 'tried.json', { fetchJSON, retries: 1, retryDelayMs }); if (r.found && Array.isArray(r.data?.calls)) calls = r.data.calls; } catch (e) { console.warn(`tried.json: ${e.message} (assuming this hour's calls were made)`); calls = Array(11).fill(new Date(now).toISOString()); }
    if (calls.length) writeFileSync(new URL('tried.json', outDir), JSON.stringify({ ...own, calls }));
  }
  let budgetTight = remainingCalls(outDir, now) < 3;
  const recent = await launches({ outDir, fetchJSON, llUrl, siteUrl, restoreFile, now, retryDelayMs });

  let triedStations = false, triedFleet = false;
  if (fresh('stations.json', 55, outDir, now) || triedWithin('stations', 55, outDir, now)) {
    console.log('stations.json: still fresh or tried recently, skipped');
  } else if (budgetTight || !hasRoomFor(2, outDir, now)) {
    budgetTight = true;
    console.log('stations.json: skipped (Launch Library hourly call limit reached; kept last file)');
  } else {
    triedStations = true;
    await fetchStations({ outDir, fetchJSON, llUrl, restoreFile, now });
  }

  if (fresh('fleet.json', 715, outDir, now) || triedWithin('fleet', 175, outDir, now)) {
    console.log('fleet.json: still fresh or tried recently, skipped');
  } else if (justFlown(readJSON('launches.json', null, outDir), now).length) {
    console.log('fleet.json: skipped (a launch has just gone up: its result comes first)');
  } else if (budgetTight || !hasRoomFor(3, outDir, now)) {
    budgetTight = true;
    console.log('fleet.json: skipped (Launch Library hourly call limit reached; kept last file)');
  } else {
    triedFleet = true;
    await fetchFleet({ outDir, fetchJSON, llUrl, restoreFile, now });
  }

  await archive(Array.isArray(recent) ? recent : [], false, { outDir, fetchJSON, siteUrl: archiveSiteUrl, llUrl, retryDelayMs, now, allowPage: !budgetTight });

  const fleetTriedRecently = fresh('fleet.json', 55, outDir, now) || triedWithin('fleet', 55, outDir, now);
  const fleetDueSoon = !fresh('fleet.json', 715 - 55, outDir, now) && !triedWithin('fleet', 175 - 55, outDir, now);
  await fetchRocketSizes({ outDir, fetchJSON, llUrl, now, fetchedStations: triedStations, fetchedFleet: triedFleet, skip: budgetTight || fleetTriedRecently || fleetDueSoon });
}

const isMain = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (isMain) {
  mkdirSync(OUT, { recursive: true });
  if (process.argv.includes('--fixture')) await fixture();
  else {
    await runScheduled();
    // a deploy with no launches or no orbits, or with sample data in them, must not happen: fail the run, and the site keeps
    // serving the last good deploy (the next run tries again)
    const bad = ['sats.json', 'launches.json'].filter(f => { const d = readJSON(f, null); return !d || d.src === 'fixture'; });
    if (bad.length) { console.error(`No real data for ${bad.join(' and ')}: not deploying.`); process.exitCode = 1; }
  }
  writeSatCounts();
  writeRockets();
  feeds();
}
