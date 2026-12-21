// The next launches, from the packed Launch Library 2 file the deploy job writes (public/data/launches.json),
// turned into the events the Now page draws.
// @ts-ignore: shared with the data job, plain JS
import { packLaunch, slips } from '../launch/pack.mjs';
// @ts-ignore
import { shortRocket } from '../launch/ics.mjs';

/** One packed launch (see src/launch/pack.mjs for every field) */
export interface Launch {
  id: string; name: string; net: string; prec: string | null; status: string | null; statusName: string | null;
  provider: string | null; providerAbbr?: string | null; rocket: string | null; mission: string | null; missionType: string | null; orbit: string | null;
  pad: string | null; site: string | null; tz: string | null; lat: number | null; lon: number | null; live: boolean;
  [k: string]: any;
}
export type History = Record<string, { first: string; seen: [string, string, string | null, string | null][]; lastSeen?: string }>;

let list: Launch[] | null = null, recent: Launch[] = [], hist: History = {}, feeds: { id: string; name: string; n: number }[] = [];
let at = '', src = '', live: Record<string, number> = {};
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(f => f());
export const launchesAt = () => at;
/** where launches.json came from ('fixture' marks made-up sample data, which must never pass for live) */
export const launchesSrc = () => src;
export const allLaunches = () => list || [];
export const recentLaunches = () => recent;
export const launchHistory = (id: string) => hist[id] || null;
/** the history file, plus any changes this page saw itself (from Launch Library directly) that the file doesn't have yet */
function mergeHist(file: History, mine: History): History {
  const out: any = { ...file };
  for (const [id, e] of Object.entries(mine as any) as [string, any][]) {
    const f = out[id]; if (!f) { out[id] = e; continue; }
    const seen = [...(f.seen || [])]; for (const r of e.seen || []) if (!seen.some((x: any) => x[1] === r[1] && x[3] === r[3])) seen.push(r);
    seen.sort((a: any, b: any) => Date.parse(a[0]) - Date.parse(b[0])); out[id] = { ...f, seen };
  }
  return out;
}
export const slipCount = (id: string): number => slips(hist[id]);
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
  const a = d.launches.filter(validLaunch), b = (Array.isArray(d.recent) ? d.recent : []).filter(validLaunch);
  return { launches: a, recent: b, dropped: d.launches.length + (Array.isArray(d.recent) ? d.recent.length : 0) - a.length - b.length };
}
function take(d: any) {
  if (!d || (d.at || '') <= at && list) return false;
  const ok = checkLaunchFile(d);
  if (!ok) { console.warn('Apogee: launches.json is not in the shape the app expects; kept what it had'); return false; }
  if (ok.dropped) console.warn(`Apogee: ${ok.dropped} launches dropped (missing id, name or time)`);
  list = ok.launches; recent = ok.recent; at = d.at || ''; src = String(d.src || '');
  return true;
}
export async function loadLaunches(url = 'data/launches.json') {
  try {
    const [d, h, c] = await Promise.all([
      fetch(url, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))),
      fetch('data/launch-history.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : {})).catch(() => ({})),
      fetch('cal/index.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : { feeds: [] })).catch(() => ({ feeds: [] })),
    ]);
    take(d); hist = h || {}; feeds = c.feeds || []; emit();
  } catch (e) { console.warn('Apogee: no launch data', e); }
  setInterval(() => reload(url), 10 * 60e3);
  setInterval(() => nearT0(false), 30e3); nearT0(false);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { reload(url); nearT0(true); } });
}
async function reload(url: string) {
  try {
    const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) return; const d = await r.json();
    if (take(d)) { const h = await fetch('data/launch-history.json', { cache: 'no-cache' }).then(x => (x.ok ? x.json() : null)).catch(() => null); if (h) hist = mergeHist(h, hist); emit(); }
  } catch { /* offline: keep what we have */ }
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
const HOLD_GAP_MS = 10 * 60e3;
const VIS_GAP_MS = 2 * 60e3;
const BACKOFF_MIN = [5, 10, 20, 30] as const;
const DONE_STATUS = new Set(['Success', 'Failure', 'Partial Failure']);

let direct = true;
let polling = false;
let failStreak = 0;
let corsStreak = 0;
let backoffUntil = 0;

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

function applyBackoff(now: number, corsLike: boolean) {
  if (corsLike) {
    corsStreak++;
    if (corsStreak >= 2) { direct = false; return; }
  } else {
    corsStreak = 0;
  }
  failStreak++;
  const mins = BACKOFF_MIN[Math.min(failStreak - 1, BACKOFF_MIN.length - 1)];
  backoffUntil = now + mins * 60e3;
}

export async function nearT0(fromVisible = false): Promise<boolean> {
  if (!direct || polling || !list || !list.length || document.hidden) return false;
  const now = Date.now();
  if (now < backoffUntil) return false;

  const cands = eligibleCandidates(list, now);
  if (!cands.length) return false;

  const lastOk = readLastSuccess();
  const doneMap = readCheckpoints();
  let chosen: { l: Launch; cpKey: string; dueCp: number | null; hadPrev: boolean; prevVal: number } | null = null;

  for (const c of cands) {
    const t = Date.parse(c.net);
    const cpKey = `${c.id}@${c.net}`;
    const dueCp = latestPassedCheckpoint(t, now);
    const hadPrev = typeof doneMap[cpKey] === 'number';
    const prevVal = hadPrev ? doneMap[cpKey] : -Infinity;
    const holdDue = c.status === 'Hold' && (now - lastOk >= HOLD_GAP_MS || (fromVisible && now - lastOk > VIS_GAP_MS));
    const cpDue = c.status !== 'Hold' && dueCp != null && dueCp > prevVal;
    if (holdDue || cpDue) {
      chosen = { l: c, cpKey, dueCp, hadPrev, prevVal };
      break;
    }
  }
  if (!chosen && fromVisible && now - lastOk > VIS_GAP_MS) {
    const c = cands[0];
    const cpKey = `${c.id}@${c.net}`;
    const dueCp = latestPassedCheckpoint(Date.parse(c.net), now);
    const hadPrev = typeof doneMap[cpKey] === 'number';
    const prevVal = hadPrev ? doneMap[cpKey] : -Infinity;
    chosen = { l: c, cpKey, dueCp, hadPrev, prevVal };
  }
  if (!chosen) return false;

  if (readBudget(now).length >= MAX_CALLS_PER_HOUR) return false;

  const { l, cpKey, dueCp, hadPrev, prevVal } = chosen;
  const claimed = dueCp != null && dueCp > prevVal;
  const fail = (corsLike: boolean) => {
    if (claimed && dueCp != null) rollbackCheckpoint(cpKey, dueCp, hadPrev, prevVal);
    applyBackoff(now, corsLike);
    return false;
  };

  polling = true;
  if (claimed && dueCp != null) writeCheckpoint(cpKey, dueCp);
  recordBudgetCall(now);
  try {
    const r = await fetch(`https://ll.thespacedevs.com/2.3.0/launches/${l.id}/?mode=detailed`);
    if (r.status === 429 || !r.ok) return fail(false);
    const raw = await r.json();
    if (!raw || typeof raw !== 'object') return fail(false);
    const fresh = packLaunch(raw) as Launch;
    if (!validLaunch(fresh)) return fail(false);

    failStreak = 0;
    corsStreak = 0;
    backoffUntil = 0;
    const doneAt = Date.now();
    writeLastSuccess(doneAt);
    if (dueCp != null) writeCheckpoint(cpKey, dueCp);
    const freshDue = latestPassedCheckpoint(Date.parse(fresh.net), doneAt);
    if (fresh.net === l.net && freshDue != null) writeCheckpoint(`${fresh.id}@${fresh.net}`, freshDue);

    live[l.id] = doneAt;
    const old = list.find(x => x.id === l.id);
    if (old && (old.net !== fresh.net || old.status !== fresh.status)) {
      const e = hist[l.id] || { first: old.net, seen: [[at || new Date(doneAt).toISOString(), old.net, old.prec, old.status]] };
      e.seen = [...e.seen, [new Date(doneAt).toISOString(), fresh.net, fresh.prec, fresh.status]]; hist[l.id] = e;
    }
    list = [...list.filter(x => x.id !== l.id), fresh].sort((a, b) => Date.parse(a.net) - Date.parse(b.net));
    emit();
    return true;
  } catch (err) {
    const online = typeof navigator === 'undefined' || navigator.onLine !== false;
    const corsLike = err instanceof TypeError && online;
    return fail(corsLike);
  } finally {
    polling = false;
  }
}

// ---- watching: which launches you follow, kept on this device ----
export interface Watch { at: number; net: string; status: string | null; cal?: 'google' | 'ics' | 'gtemplate' | null; calNet?: string; gseq?: number }
const wl = new Set<() => void>();
export function readWatch(): Record<string, Watch> { try { return JSON.parse(localStorage.getItem(WATCH_KEY) || '{}') || {}; } catch { return {}; } }
function writeWatch(w: Record<string, Watch>) { try { localStorage.setItem(WATCH_KEY, JSON.stringify(w)); } catch { /* private mode */ } wl.forEach(f => f()); }
export function onWatch(fn: () => void) { wl.add(fn); return () => wl.delete(fn); }
export function isWatched(id: string) { return !!readWatch()[id]; }
export function watch(l: Launch) { const w = readWatch(); w[l.id] = { at: Date.now(), net: l.net, status: l.status, cal: null }; writeWatch(w); }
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
/** a scrub: Launch Library has no "scrubbed" status; a scrubbed launch just gets a new time (often a day later) and
 *  goes back to TBC or Go. So: the time moved 6 h or more later, the move was seen around that attempt's countdown
 *  (3 h before its T-0 to 6 h after: the history file can take a while to catch it), and it happened within the last 18 h. Returns when the attempt was, and the
 *  reason when Launch Library's latest note gives one. */
export function scrubOf(l: Launch, now = Date.now()): { was: number; at: number; why: string | null } | null {
  const e = hist[l.id] as any, seen = (e && e.seen) || [], cur = Date.parse(l.net);
  for (let i = seen.length - 1; i > 0; i--) {
    const at = Date.parse(seen[i][0]), t = Date.parse(seen[i][1]), pt = Date.parse(seen[i - 1][1]);
    if (!(t - pt >= 6 * 3600e3) || Math.abs(t - cur) > 3600e3) continue;
    if (at >= pt - 3 * 3600e3 && at <= pt + 6 * 3600e3 && now - at < 18 * 3600e3) {
      const u = ((l as any).updates || []).find((x: any) => now - Date.parse(x.t) < 12 * 3600e3 && /scrub|stand(ing)? down|abort|leak|weather|recycl/i.test(x.text || ''));
      const w = u ? String(u.text).replace(/\s+/g, ' ').trim().split(/(?<=\.)\s/)[0].replace(/\.$/, '') : null;   /* its first sentence: the next try is said beside it */
      return { was: pt, at, why: w && w.length > 90 ? w.slice(0, w.lastIndexOf(' ', 88)) + '…' : w };
    }
  }
  return null;
}

export function liveEvents(start: number, now = Date.now(), n = 4) {
  if (!list) return null;
  const out = [];
  for (const l of list) {
    const t = Date.parse(l.net);
    if (!isFinite(t) || t < now - 2 * 3600e3) continue;
    const [tz, tzn] = zone(l.tz, t), rem = (t - now) / 1000;
    const crewed = /human|crew/i.test(l.missionType || '') || /crew|soyuz|shenzhou|axiom/i.test(l.mission || '');
    const st = l.status || '';
    const base = st === 'Hold' ? 'hold' : st === 'In Flight' || l.live && rem < 0 ? 'live'
      : st === 'Go' && rem < 3600 ? 'go' : scrubOf(l, now) ? 'scrub' : st === 'Go' && (l.prec === 'SEC' || l.prec === 'MIN') ? 'conf' : 'net';
    const sc = base === 'scrub' ? scrubOf(l, now) : null;
    // no announced payload (common for Chinese launches): name it by its rocket, and credit the operator
    const unknown = !l.mission || /unknown|undisclosed|tbd|classified payload/i.test(l.mission);
    out.push({
      id: 'll:' + l.id, name: unknown ? (l.rocket || l.name.split('|')[0].trim()) : l.mission,
      vehicle: unknown ? (l.providerAbbr || l.provider || 'Launch') : (shortRocket(l.rocket) || l.provider || 'Rocket'), site: shortSite(l),
      pad: (l.site || '').split(',')[0].toUpperCase(), lat: l.lat ?? 0, lon: l.lon ?? 0, tz, tzn,
      glyph: crewed ? 'ic-station' : 'ic-rocket', off: (t - start) / 1000, base, provider: l.provider, statusName: l.statusName, scrubWhy: sc ? sc.why : null, live: true,
    });
    if (out.length >= n) break;
  }
  return out;
}

export function nextOf(re: RegExp, start: number) {
  return (liveEvents(start, Date.now(), 30) || []).find(e => re.test(e.vehicle));
}
