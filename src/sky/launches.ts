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
  setInterval(nearT0, 30e3); nearT0();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { reload(url); nearT0(); } });
}
async function reload(url: string) {
  try {
    const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) return; const d = await r.json();
    if (take(d)) { const h = await fetch('data/launch-history.json', { cache: 'no-cache' }).then(x => (x.ok ? x.json() : null)).catch(() => null); if (h) hist = mergeHist(h, hist); emit(); }
  } catch { /* offline: keep what we have */ }
}

// Near T-0 the hourly file is too slow, so the page asks Launch Library itself for the one launch that matters:
// every 5 minutes in the last two hours, every 2 minutes from T-15 to T+20 (and while it is in flight), for the
// soonest launch and any you watch. Shared across open tabs, and inside Launch Library's 15 calls an hour.
let direct = true;
const WATCH_KEY = 'apogee.watch';
async function nearT0() {
  if (!direct || !list || !list.length || document.hidden) return;
  const now = Date.now(), watched = Object.keys(readWatch());
  const cands = list.filter(l => { const t = Date.parse(l.net); return (t > now - 3600e3 && t < now + 2 * 3600e3) || l.status === 'In Flight' || l.status === 'Hold' && t < now + 6 * 3600e3; })
    .sort((a, b) => (watched.includes(b.id) ? 1 : 0) - (watched.includes(a.id) ? 1 : 0) || Date.parse(a.net) - Date.parse(b.net));
  const l = cands[0]; if (!l) return;
  const t = Date.parse(l.net), hot = (t - now < 15 * 60e3 && now - t < 20 * 60e3) || l.status === 'In Flight', gap = hot ? 2 * 60e3 : 5 * 60e3;
  try { const last = Number(localStorage.getItem('apogee.ll2') || 0); if (now - last < gap) return; localStorage.setItem('apogee.ll2', String(now)); } catch { /* fine */ }
  try {
    const r = await fetch(`https://ll.thespacedevs.com/2.3.0/launches/${l.id}/?mode=detailed`);
    if (r.status === 429) return; if (!r.ok) return;
    const fresh = packLaunch(await r.json()) as Launch;
    live[l.id] = Date.now();
    const old = list.find(x => x.id === l.id);
    if (old && (old.net !== fresh.net || old.status !== fresh.status)) {
      const e = hist[l.id] || { first: old.net, seen: [[at || new Date().toISOString(), old.net, old.prec, old.status]] };
      e.seen = [...e.seen, [new Date().toISOString(), fresh.net, fresh.prec, fresh.status]]; hist[l.id] = e;
    }
    list = [...list.filter(x => x.id !== l.id), fresh].sort((a, b) => Date.parse(a.net) - Date.parse(b.net));
    emit();
  } catch { direct = false; /* blocked (CORS or offline): the hourly file still covers it */ }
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
