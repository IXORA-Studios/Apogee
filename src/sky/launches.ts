// The next launches, from the packed Launch Library 2 file the deploy job writes (public/data/launches.json),
// turned into the events the Now page draws.
// @ts-ignore: shared with the data job, plain JS
import { packLaunch, slips, detectScrub, isValidHistory, historyEntry, historyCount, historyUpdated, mergeHistory, seqOf } from '../launch/pack.mjs';
// @ts-ignore
import { asFlown } from '../launch/outcome.js';
import { shortRocket } from '../launch/ics.mjs';
// @ts-ignore
import { companyIdOf } from '../explore/links.js';

/** One packed launch (see src/launch/pack.mjs for every field) */
export interface Launch {
  id: string; name: string; net: string; prec: string | null; status: string | null; statusName: string | null;
  provider: string | null; providerAbbr?: string | null; rocket: string | null; mission: string | null; missionType: string | null; orbit: string | null;
  pad: string | null; site: string | null; tz: string | null; lat: number | null; lon: number | null; live: boolean;
  [k: string]: any;
}
export type HistoryEntry = { first: string; seen: [string, string, string | null, string | null][]; lastSeen?: string; seq?: number };
export type History = Record<string, any>;

let list: Launch[] | null = null, recent: Launch[] = [], hist: History = {}, feeds: { id: string; name: string; n: number }[] = [];
let at = '', src = '', live: Record<string, number> = {};
const liveOverlay = new Map<string, { launch: Launch; fetchedAt: number }>();
let histOk = false, histAt = '';
let wired = false;
const FETCH_TIMEOUT_MS = 15e3;

function raceSignal<T>(p: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return p;
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason ?? new DOMException('The operation timed out.', 'TimeoutError'));
    if (signal.aborted) { onAbort(); return; }
    signal.addEventListener('abort', onAbort, { once: true });
    p.then(
      val => { signal.removeEventListener('abort', onAbort); resolve(val); },
      err => { signal.removeEventListener('abort', onAbort); reject(err); },
    );
  });
}

async function withTimeout<T>(fn: (signal?: AbortSignal) => Promise<T>, ms = FETCH_TIMEOUT_MS): Promise<T> {
  let id: ReturnType<typeof setTimeout> | undefined;
  let signal: AbortSignal | undefined;
  const native = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(ms) : undefined;
  if (typeof AbortController !== 'undefined') {
    const ctrl = new AbortController();
    id = setTimeout(() => ctrl.abort(new DOMException('The operation timed out.', 'TimeoutError')), ms);
    signal = native && typeof AbortSignal.any === 'function' ? AbortSignal.any([native, ctrl.signal]) : ctrl.signal;
  } else {
    signal = native;
  }
  try {
    return await raceSignal(fn(signal), signal);
  } finally {
    if (id !== undefined) clearTimeout(id);
  }
}
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(f => f());
export const launchesAt = () => at;
/** where launches.json came from ('fixture' marks made-up sample data, which must never pass for live) */
export const launchesSrc = () => src;
export const allLaunches = () => list || [];
export const recentLaunches = () => recent;
export const launchHistory = (id: string): HistoryEntry | null => historyEntry(hist, id);
export const slipCount = (id: string): number => slips(launchHistory(id));
export const calFeeds = () => feeds;
export const liveCheckedAt = (id: string) => live[id] || 0;
export function launchById(id: string) { return (list || []).find(l => l.id === id) || recent.find(l => l.id === id) || null; }
export function onLaunches(fn: () => void) { listeners.add(fn); if (list) fn(); return () => listeners.delete(fn); }

// A launch the app can draw: an id, a name and a parseable time. Anything else (an upstream field renamed, a half-written
// file) is dropped with a warning instead of breaking every page that reads the list.
export function validLaunch(l: any): l is Launch {
  return !!l && typeof l === 'object' && typeof l.id === 'string' && !!l.id && typeof l.name === 'string' && typeof l.net === 'string' && isFinite(Date.parse(l.net));
}
export function checkLaunchFile(d: any): { launches: Launch[]; recent: Launch[]; dropped: number } | null {
  if (!d || typeof d !== 'object' || !Array.isArray(d.launches) || typeof d.at !== 'string') return null;
  const a = d.launches.filter(validLaunch), b = (Array.isArray(d.recent) ? d.recent : []).filter(validLaunch).map(asFlown);
  return { launches: a, recent: b, dropped: d.launches.length + (Array.isArray(d.recent) ? d.recent.length : 0) - a.length - b.length };
}
function take(d: any) {
  if (!d || (d.at || '') <= at && list) return false;
  const ok = checkLaunchFile(d);
  if (!ok) { console.warn('Apogee: launches.json is not in the shape the app expects; kept what it had'); return false; }
  if (ok.dropped) console.warn(`Apogee: ${ok.dropped} launches dropped (missing id, name or time)`);
  // Keep a fresher direct poll over an older file unless the file's own `updated` for that launch is newer;
  // if the launch is in the file's recent list, the recent record always wins.
  const fileAtMs = Date.parse(d.at || '');
  const recentById = new Map(ok.recent.map(r => [r.id, r]));
  for (const id of recentById.keys()) liveOverlay.delete(id);
  const seenIds = new Set<string>();
  const merged = ok.launches.map(fileLaunch => {
    seenIds.add(fileLaunch.id);
    const rec = recentById.get(fileLaunch.id);
    if (rec) return rec;
    const ov = liveOverlay.get(fileLaunch.id);
    if (!ov) return fileLaunch;
    const polledAfterFile = isFinite(fileAtMs) && ov.fetchedAt > fileAtMs;
    const fileUpd = typeof fileLaunch.updated === 'string' ? Date.parse(fileLaunch.updated) : NaN;
    const ovUpd = typeof ov.launch.updated === 'string' ? Date.parse(ov.launch.updated) : NaN;
    const fileUpdatedNewer = isFinite(fileUpd) && (isFinite(ovUpd) ? fileUpd > ovUpd : fileUpd > ov.fetchedAt);
    if (polledAfterFile && !fileUpdatedNewer) return ov.launch;
    liveOverlay.delete(fileLaunch.id);
    return fileLaunch;
  }).sort((a, b) => Date.parse(a.net) - Date.parse(b.net));
  for (const id of liveOverlay.keys()) if (!seenIds.has(id)) liveOverlay.delete(id);
  list = merged; recent = ok.recent; at = d.at || ''; src = String(d.src || '');
  return true;
}
function historyNeedsRefresh(): boolean {
  if (!histOk || historyCount(hist) === 0) return true;
  if (at && (!histAt || histAt < at)) return true;
  return false;
}
async function fetchHistory(): Promise<boolean> {
  try {
    const h = await withTimeout(async signal => {
      const r = await fetch('data/launch-history.json', signal ? { cache: 'no-cache', signal } : { cache: 'no-cache' });
      return r.ok ? r.json() : null;
    });
    if (!isValidHistory(h)) return false;
    const hAt = historyUpdated(h);
    if (hAt && hAt > histAt) histAt = hAt;
    hist = mergeHistory(h, hist);
    histOk = true;
    return true;
  } catch {
    return false;
  }
}

export async function loadLaunches(url = 'data/launches.json') {
  try {
    const [d, h, c] = await Promise.all([
      withTimeout(async signal => {
        const r = await fetch(url, signal ? { cache: 'no-cache', signal } : { cache: 'no-cache' });
        return r.ok ? r.json() : Promise.reject(new Error(String(r.status)));
      }),
      withTimeout(async signal => {
        const r = await fetch('data/launch-history.json', signal ? { cache: 'no-cache', signal } : { cache: 'no-cache' });
        return r.ok ? r.json() : null;
      }).catch(() => null),
      withTimeout(async signal => {
        const r = await fetch('cal/index.json', signal ? { cache: 'no-cache', signal } : { cache: 'no-cache' });
        return r.ok ? r.json() : { feeds: [] };
      }).catch(() => ({ feeds: [] })),
    ]);
    take(d);
    if (isValidHistory(h)) { hist = mergeHistory(h, hist); histAt = historyUpdated(h); histOk = true; }
    else { histOk = false; }
    feeds = c.feeds || [];
    emit();
  } catch (e) { console.warn('Apogee: no launch data', e); }
  if (!wired) {
    wired = true;
    const wakeAndPoll = async (fromOnline: boolean) => {
      if (fromOnline && offlineBackoff) {
        backoffUntil = 0;
        failStreak = 0;
        offlineBackoff = false;
      }
      await reload(url);
      if (!document.hidden) await nearT0(true);
    };
    setInterval(() => { if (!document.hidden) void reload(url); }, 5 * 60e3);   // the file is new every 10 minutes; unchanged, the server says so without sending it again
    setInterval(() => nearT0(false), 30e3);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void wakeAndPoll(false); });
    window.addEventListener('online', () => { void wakeAndPoll(true); });
  }
  nearT0(false);
}
export async function reload(url = 'data/launches.json') {
  let changed = false;
  try {
    const d = await withTimeout(async signal => {
      const r = await fetch(url, signal ? { cache: 'no-cache', signal } : { cache: 'no-cache' });
      return r.ok ? r.json() : null;
    });
    if (d && take(d)) changed = true;
  } catch { /* offline: keep what we have */ }
  if (changed || historyNeedsRefresh()) {
    if (await fetchHistory()) changed = true;
  }
  if (changed) emit();
}

// Near T-0 the 20-minute file is too slow, so the page asks Launch Library itself at key checkpoints around the
// soonest candidate: T-90m, T-45m, T-20m, T-10m, T-3m, T+1m, T+5m, T+15m (or every 10 min while on Hold, and once
// when returning to a visible tab if > 2 min have passed). Shared across tabs and capped at 8 calls per rolling hour.
export const CHECKPOINTS_MIN = [-90, -45, -20, -10, -3, 1, 5, 15] as const;
const WATCH_KEY = 'apogee.watch';
const LL2_KEY = 'apogee.ll2';
const LL2_BUDGET_KEY = 'apogee.ll2.calls';
const LL2_CP_KEY = 'apogee.ll2.cp';
const HOUR_MS = 3600e3;
const MAX_CALLS_PER_HOUR = 8;
const HOLD_VIS_BUDGET = 5;   // Hold and return-to-tab calls may use at most 5 of the 8, leaving 3 for T-0 checkpoints
const HOLD_GAP_MS = 10 * 60e3;
const VIS_GAP_MS = 2 * 60e3;
const BACKOFF_MIN = [5, 10, 20, 30] as const;
const DONE_STATUS = new Set(['Success', 'Failure', 'Partial Failure']);

let direct = true;
let polling = false;
let failStreak = 0;
let corsStreak = 0;
let backoffUntil = 0;
let offlineBackoff = false;

function readLastSuccess(): number {
  try { return Number(localStorage.getItem(LL2_KEY) || 0) || 0; } catch { return 0; }
}
function writeLastSuccess(now: number) {
  try { localStorage.setItem(LL2_KEY, String(now)); } catch { /* private mode */ }
}
function readBudget(now: number): number[] {
  try {
    const arr = JSON.parse(localStorage.getItem(LL2_BUDGET_KEY) || '[]');
    if (!Array.isArray(arr)) return [];
    return arr.filter((x: unknown): x is number => typeof x === 'number' && isFinite(x) && now - x < HOUR_MS && x <= now + 60e3);
  } catch { return []; }
}
function recordBudgetCall(now: number) {
  const arr = readBudget(now);
  arr.push(now);
  try { localStorage.setItem(LL2_BUDGET_KEY, JSON.stringify(arr)); } catch { /* private mode */ }
}
function readCheckpoints(): Record<string, number> {
  try {
    const o = JSON.parse(localStorage.getItem(LL2_CP_KEY) || '{}');
    return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  } catch { return {}; }
}
function writeCheckpoint(key: string, cpMin: number) {
  const map = readCheckpoints();
  map[key] = cpMin;
  const keys = Object.keys(map);
  if (keys.length > 20) for (const k of keys.slice(0, keys.length - 20)) delete map[k];
  try { localStorage.setItem(LL2_CP_KEY, JSON.stringify(map)); } catch { /* private mode */ }
}
function rollbackCheckpoint(key: string, claimedCp: number, hadPrev: boolean, prevVal: number) {
  const map = readCheckpoints();
  if (map[key] !== claimedCp) return;
  if (hadPrev) map[key] = prevVal;
  else delete map[key];
  try { localStorage.setItem(LL2_CP_KEY, JSON.stringify(map)); } catch { /* private mode */ }
}

function eligibleCandidates(launches: Launch[], now = Date.now(), watched: string[] = Object.keys(readWatch())): Launch[] {
  const wSet = new Set(watched);
  return launches.filter(l => {
    const t = Date.parse(l.net);
    if (!isFinite(t)) return false;
    if (l.status === 'Hold') return Math.abs(t - now) < 6 * HOUR_MS;
    if (l.status === 'In Flight') return now - t < 2 * HOUR_MS && t - now < 2 * HOUR_MS;
    if (l.status && DONE_STATUS.has(l.status)) return false;
    return t > now - HOUR_MS && t < now + 2 * HOUR_MS;
  }).sort((a, b) => {
    const da = Math.abs(Date.parse(a.net) - now), db = Math.abs(Date.parse(b.net) - now);
    if (da !== db) return da - db;
    return (wSet.has(b.id) ? 1 : 0) - (wSet.has(a.id) ? 1 : 0);
  });
}

/** Pick the single most imminent eligible candidate for direct LL2 polling (watch list breaks ties only). */
export function selectCandidate(launches: Launch[], now = Date.now(), watched: string[] = Object.keys(readWatch())): Launch | null {
  return eligibleCandidates(launches, now, watched)[0] || null;
}

function latestPassedCheckpoint(t: number, now: number): number | null {
  let due: number | null = null;
  for (const cp of CHECKPOINTS_MIN) if (now >= t + cp * 60e3) due = cp;
  return due;
}

function applyBackoff(now: number, corsLike: boolean, offline = false) {
  if (corsLike) {
    corsStreak++;
    if (corsStreak >= 2) { direct = false; return; }
  } else {
    corsStreak = 0;
  }
  failStreak++;
  offlineBackoff = offline;
  const mins = BACKOFF_MIN[Math.min(failStreak - 1, BACKOFF_MIN.length - 1)];
  backoffUntil = now + mins * 60e3;
}

export async function nearT0(fromVisible = false): Promise<boolean> {
  if (!direct || polling || !list || !list.length || document.hidden) return false;
  const now = Date.now();
  if (now < backoffUntil) return false;

  const cands = eligibleCandidates(list, now);
  if (!cands.length) return false;

  const used = readBudget(now).length;
  if (used >= MAX_CALLS_PER_HOUR) return false;
  const allowHoldOrVis = used < HOLD_VIS_BUDGET;

  const lastOk = readLastSuccess();
  const doneMap = readCheckpoints();
  let chosen: { l: Launch; cpKey: string; dueCp: number | null; hadPrev: boolean; prevVal: number } | null = null;

  for (const c of cands) {
    const t = Date.parse(c.net);
    const cpKey = `${c.id}@${c.net}`;
    const dueCp = latestPassedCheckpoint(t, now);
    const hadPrev = typeof doneMap[cpKey] === 'number';
    const prevVal = hadPrev ? doneMap[cpKey] : -Infinity;
    const holdDue = allowHoldOrVis && c.status === 'Hold' && (now - lastOk >= HOLD_GAP_MS || (fromVisible && now - lastOk > VIS_GAP_MS));
    const cpDue = c.status !== 'Hold' && dueCp != null && dueCp > prevVal;
    if (holdDue || cpDue) {
      chosen = { l: c, cpKey, dueCp, hadPrev, prevVal };
      break;
    }
  }
  if (!chosen && allowHoldOrVis && fromVisible && now - lastOk > VIS_GAP_MS) {
    const c = cands[0];
    const cpKey = `${c.id}@${c.net}`;
    const dueCp = latestPassedCheckpoint(Date.parse(c.net), now);
    const hadPrev = typeof doneMap[cpKey] === 'number';
    const prevVal = hadPrev ? doneMap[cpKey] : -Infinity;
    chosen = { l: c, cpKey, dueCp, hadPrev, prevVal };
  }
  if (!chosen) return false;

  const { l, cpKey, dueCp, hadPrev, prevVal } = chosen;
  const claimed = dueCp != null && dueCp > prevVal;
  const fail = (corsLike: boolean, offline = false) => {
    if (claimed && dueCp != null) rollbackCheckpoint(cpKey, dueCp, hadPrev, prevVal);
    applyBackoff(Date.now(), corsLike, offline);
    return false;
  };

  polling = true;
  if (claimed && dueCp != null) writeCheckpoint(cpKey, dueCp);
  recordBudgetCall(now);
  try {
    const raw = await withTimeout(async signal => {
      const r = await fetch(`https://ll.thespacedevs.com/2.3.0/launches/${l.id}/?mode=detailed`, signal ? { signal } : undefined);
      if (r.status === 429 || !r.ok) return null;
      return r.json();
    });
    if (!raw || typeof raw !== 'object') return fail(false, false);
    const fresh = packLaunch(raw) as Launch;
    if (!validLaunch(fresh)) return fail(false, false);

    failStreak = 0;
    corsStreak = 0;
    backoffUntil = 0;
    offlineBackoff = false;
    const doneAt = Date.now();
    writeLastSuccess(doneAt);
    if (dueCp != null) writeCheckpoint(cpKey, dueCp);
    const freshDue = latestPassedCheckpoint(Date.parse(fresh.net), doneAt);
    if (fresh.net === l.net && freshDue != null) writeCheckpoint(`${fresh.id}@${fresh.net}`, freshDue);

    // If a file reload moved this launch into `recent` while the direct poll was in flight, let `recent` win.
    if (recent.some(x => x.id === l.id)) {
      liveOverlay.delete(l.id);
      return true;
    }

    live[l.id] = doneAt;
    liveOverlay.set(l.id, { launch: fresh, fetchedAt: doneAt });
    const old = list.find(x => x.id === l.id);
    if (old && (old.net !== fresh.net || old.prec !== fresh.prec || old.status !== fresh.status)) {
      const e = launchHistory(l.id) || { first: old.net, seen: [[at || new Date(doneAt).toISOString(), old.net, old.prec, old.status]], seq: 0 };
      const nextSeq = seqOf(e) + 1;
      e.seen = [...e.seen, [new Date(doneAt).toISOString(), fresh.net, fresh.prec, fresh.status]];
      e.seq = nextSeq;
      hist[l.id] = e;
    }
    list = [...list.filter(x => x.id !== l.id), fresh].sort((a, b) => Date.parse(a.net) - Date.parse(b.net));
    emit();
    return true;
  } catch (err) {
    const isTimeout = (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError'))
      || (typeof DOMException !== 'undefined' && err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError'));
    const online = typeof navigator === 'undefined' || navigator.onLine !== false;
    const corsLike = !isTimeout && err instanceof TypeError && online;
    return fail(corsLike, !online);
  } finally {
    polling = false;
  }
}

// ---- watching: which launches you follow, kept on this device ----
export interface Watch { at: number; net: string; status: string | null; co?: string | null; cal?: 'google' | 'ics' | 'gtemplate' | null; calNet?: string; gseq?: number; nmoved?: boolean; nhold?: boolean; fired?: Record<string, number>; holdEp?: number; lastStatus?: string | null }
const wl = new Set<() => void>();
export function readWatch(): Record<string, Watch> { try { return JSON.parse(localStorage.getItem(WATCH_KEY) || '{}') || {}; } catch { return {}; } }
function writeWatch(w: Record<string, Watch>) { try { localStorage.setItem(WATCH_KEY, JSON.stringify(w)); } catch { /* private mode */ } wl.forEach(f => f()); }
export function onWatch(fn: () => void) { wl.add(fn); return () => wl.delete(fn); }
export function isWatched(id: string) { return !!readWatch()[id]; }
export function watch(l: Launch) { const w = readWatch(); w[l.id] = { at: Date.now(), net: l.net, status: l.status, co: companyIdOf(l) || null, cal: null }; writeWatch(w); }
export function unwatch(id: string) { const w = readWatch(); delete w[id]; writeWatch(w); }
export function setWatch(id: string, patch: Partial<Watch>) { const w = readWatch(); if (!w[id]) return; w[id] = { ...w[id], ...patch }; writeWatch(w); }
/** watched launches whose time has moved since they were put in a calendar */
export function movedInCalendar() {
  const w = readWatch(); return Object.entries(w).map(([id, x]) => ({ id, w: x, l: launchById(id) })).filter(o => o.l && o.w.cal && o.w.calNet && o.w.calNet !== o.l.net);
}
window.addEventListener('storage', e => { if (e.key === WATCH_KEY) wl.forEach(f => f()); });

// hours from UTC, and the short zone name, at a moment in a named time zone
function zone(tz: string | null, ms: number): [number, string] {
  if (!tz) return [0, 'UTC'];
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'short', hour: 'numeric', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', minute: 'numeric' }).formatToParts(new Date(ms));
    const get = (t: string) => Number(parts.find(p => p.type === t)?.value);
    const local = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
    const off = Math.round((local - Math.floor(ms / 60000) * 60000) / 900000) / 4;
    return [off, parts.find(p => p.type === 'timeZoneName')?.value || 'UTC'];
  } catch { return [0, 'UTC']; }
}

const shortSite = (l: Launch) => {
  const loc = (l.site || '').split(',')[0].replace(/Space Force Station|Space Center|Satellite Launch Center|Cosmodrome/g, '').trim();
  const pad = (l.pad || '').replace(/^Space Launch Complex /, 'SLC-').replace(/^Launch Complex /, 'LC-').replace(/^Orbital Launch Pad/, 'Pad');
  return [loc, pad].filter(Boolean).join(' ');
};

/** Up to `n` coming launches as Now-page events; `off` is seconds after `start` (ms). */
/** a scrub or recycle, delegated to the shared detector in src/launch/pack.mjs */
export function scrubOf(l: Launch, now = Date.now()): { was: number; at: number; why: string | null; kind: 'scrub' | 'recycle' } | null {
  return detectScrub(l, launchHistory(l.id), now) as { was: number; at: number; why: string | null; kind: 'scrub' | 'recycle' } | null;
}

export function liveEvents(start: number, now = Date.now(), n = 4) {
  if (!list) return null;
  const hasFuture = list.some(l => { const t = Date.parse(l.net); return isFinite(t) && t > now; });
  const out = [];
  for (const l of list) {
    const t = Date.parse(l.net);
    if (!isFinite(t) || t < now - 2 * 3600e3) continue;
    const st = l.status || '';
    // A launch more than 20 min past T-0 with no outcome and not In Flight, Hold or live yields the hero to the next future launch
    if (hasFuture && now - t > 20 * 60e3 && st !== 'In Flight' && st !== 'Hold' && !l.live) continue;
    const [tz, tzn] = zone(l.tz, t), rem = (t - now) / 1000;
    const crewed = /human|crew/i.test(l.missionType || '') || /crew|soyuz|shenzhou|axiom/i.test(l.mission || '');
    const sc0 = scrubOf(l, now);
    const base = st === 'In Flight' ? 'live'
      : st === 'Hold' ? (sc0 ? 'scrub' : 'hold')
      : l.live && rem < 0 ? 'live'
      : st === 'Go' && rem < 3600 ? 'go'
      : sc0 ? 'scrub'
      : st === 'Go' && (l.prec === 'SEC' || l.prec === 'MIN') ? 'conf'
      : 'net';
    const sc = base === 'scrub' ? sc0 : null;
    // no announced payload (common for Chinese launches): name it by its rocket, and credit the operator
    const unknown = !l.mission || /unknown|undisclosed|tbd|classified payload/i.test(l.mission);
    out.push({
      id: 'll:' + l.id, name: unknown ? (l.rocket || l.name.split('|')[0].trim()) : l.mission,
      vehicle: unknown ? (l.providerAbbr || l.provider || 'Launch') : (shortRocket(l.rocket) || l.provider || 'Rocket'), site: shortSite(l),
      pad: (l.site || '').split(',')[0].toUpperCase(), lat: l.lat ?? 0, lon: l.lon ?? 0, tz, tzn,
      glyph: crewed ? 'ic-station' : 'ic-rocket', off: (t - start) / 1000, base, provider: l.provider, statusName: l.statusName, scrubWhy: sc ? sc.why : null, scrubKind: sc ? sc.kind : null, scrubWas: sc ? sc.was : null, scrubAt: sc ? sc.at : null, live: true,
    });
    if (out.length >= n) break;
  }
  return out;
}

export function nextOf(re: RegExp, start: number) {
  return (liveEvents(start, Date.now(), 30) || []).find(e => re.test(e.vehicle));
}
