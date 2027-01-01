// When a launch becomes a night in the wing. The rule, as decided on 1 Jan 2027: every launch a person follows gets one by
// itself once it has really lifted off. If Apogee was open at that moment it is lit, otherwise it hangs unlit until the person
// says they were there. A launch they didn't follow counts only if its page or the countdown was up.
//
// "Really lifted off" comes from the data's status, never from the clock: T-0 passing means nothing by itself.
// Nothing here fetches a launch or runs on a timer; it looks when new data arrives and when the window comes and goes.
import { allLaunches, recentLaunches, onLaunches, readWatch, type Launch } from '../sky/launches';
// @ts-ignore plain JS
import { orbitGuess } from '../launch/path.js';
// @ts-ignore plain JS
import { loadCompany, archived } from '../launch/archive.js';
import { readBook, setNights, type Night } from './store';

/** a stretch of time Apogee was on the screen: from, to, and what it showed: 'now' (the countdown), a launch's id, or '' */
export type Segment = [number, number, string];
const OPEN = 'apogee.open', MIN = 60e3, DAY = 864e5, D = Math.PI / 180;
const UP = new Set(['In Flight', 'Success', 'Failure', 'Partial Failure']);
export const isLiftoff = (status: string | null | undefined) => UP.has(status || '');

/** which way it left the pad, in degrees from north, as the globe's path has it */
export function headingOf(l: Pick<Launch, 'lat' | 'lon'> & Record<string, any>): number | null {
  if (l.lat == null || l.lon == null) return null; const g = orbitGuess(l), s = Math.max(-1, Math.min(1, Math.cos(g.inc * D) / Math.cos(l.lat * D))), a = Math.asin(s) / D;
  return Math.round(((g.south ? 180 - a : a) + 360) % 360 * 10) / 10 % 360;
}
const nightOf = (l: Launch, there: 0 | 1, at: number): Night => ({ id: l.id, net: l.net, status: l.status || '', there, at, name: (l.name || '').slice(0, 200), mission: l.mission || null, rocket: l.rocket || null, provider: l.provider || null, pad: l.pad || null, site: l.site || null, orbit: l.orbit || null, tz: l.tz || null, lat: l.lat ?? null, lon: l.lon ?? null, az: headingOf(l) });

/** what has to change in the book, given what is known now. Pure */
export function judge({ launches, watch, open, nights, now }: { launches: Launch[]; watch: Record<string, { at: number }>; open: Segment[]; nights: Record<string, Night>; now: number }): (Night | { id: string; gone: true })[] {
  const out: (Night | { id: string; gone: true })[] = [], done = new Set<string>();
  for (const l of launches) {
    if (done.has(l.id)) continue; done.add(l.id); const old = nights[l.id]; if (old?.off) continue;
    if (!isLiftoff(l.status)) { if (old && old.status === 'In Flight' && !old.by) out.push({ id: l.id, gone: true }); continue; }   // the data called it too early
    const t = Date.parse(l.net); if (!isFinite(t) || t > now + 10 * MIN) continue;
    const w = watch[l.id], followed = !!old || (!!w && w.at <= t + 10 * MIN), seen = open.some(([a, b, on]) => a <= t + 3 * MIN && b >= t - MIN && (followed || on === 'now' || on === l.id));
    if (!followed && !seen) continue;
    const there: 0 | 1 = old && (old.by || old.there) ? old.there : seen ? 1 : 0, n = { ...nightOf(l, there, old ? old.at : now), ...(old?.by ? { by: 1 as const } : {}) };
    if (!old || old.there !== there || old.status !== n.status || old.net !== n.net) out.push(n);
  }
  return out;
}

// ---------- was Apogee open? Only stretches near a launch are written down, and only on this device
export const segmentWorthIt = ([a, b]: Segment, t0s: number[]) => t0s.some(t => a <= t + 2 * 60 * MIN && b >= t - 2 * 60 * MIN);
export const addSegment = (l: Segment[], s: Segment, now: number): Segment[] => [...l.filter(x => now - x[1] < 14 * DAY), s].slice(-60);
function readOpen(): Segment[] { try { const l = JSON.parse(localStorage.getItem(OPEN) || '[]'); return Array.isArray(l) ? l.filter((s: any) => Array.isArray(s) && isFinite(s[0]) && isFinite(s[1]) && typeof s[2] === 'string') : []; } catch { return []; } }
let from = 0, on = '';
/** what is on the screen, by the address */
export function screenOf(hash: string): string { const m = /^#launch\/([^/]+)/.exec(hash); return m ? decodeURIComponent(m[1]) : !hash || hash === '#' || hash === '#now' ? 'now' : ''; }
const known = () => [...allLaunches(), ...recentLaunches()];
function shut(now = Date.now()) { if (!from) return; const s: Segment = [from, now, on]; from = 0; if (now - s[0] < 1000 || !segmentWorthIt(s, known().map(l => Date.parse(l.net)))) return; try { localStorage.setItem(OPEN, JSON.stringify(addSegment(readOpen(), s, now))); } catch { /* no room: the launch then hangs unlit, and one tap lights it */ } }
function start(now = Date.now()) { if (!document.hidden) { from = now; on = screenOf(location.hash); } }
function moved() { const p = screenOf(location.hash); if (from && p !== on) { shut(); start(); } }

let marked = '', markedAt = 0;
/** was this launch marked in the last moments? Then its plate arrives; otherwise it is simply there */
export const justMarked = (id: string) => marked === id && Date.now() - markedAt < 6000;
const news = new Set<(n: Night) => void>();
/** hear about a launch that has just been marked as one you were at */
export function onNight(fn: (n: Night) => void) { news.add(fn); return () => { news.delete(fn); }; }
/** look at the data, and write down what has become a night */
export function look(extra: Launch[] = []) {
  const now = Date.now(), book = readBook(), l = judge({ launches: [...recentLaunches(), ...allLaunches(), ...extra], watch: readWatch(), open: from ? [...readOpen(), [from, now, on]] : readOpen(), nights: book.nights, now });
  if (!l.length || setNights(l) !== 'ok') return; for (const n of l) if (!('gone' in n) && n.there && !book.nights[n.id]?.there && now - Date.parse(n.net) < 2 * 60 * MIN) { marked = n.id; markedAt = now; news.forEach(f => f(n)); }
}
// a launch followed long ago can have left the launch list before Apogee was opened again: the archive on the site still has it
async function late() {
  const w = readWatch(), have = new Set(known().map(l => l.id)), book = readBook(), lost = Object.entries(w).filter(([id, x]) => x.co && !have.has(id) && !book.nights[id] && Date.now() - Date.parse(x.net) > DAY); if (!lost.length) return;
  await Promise.all([...new Set(lost.map(([, x]) => x.co))].map(c => loadCompany(c)));
  look(lost.map(([id]) => archived(id)).filter(Boolean) as Launch[]);
}
let on_ = false;
export function watchNights() {
  if (on_) return; on_ = true; start(); let once = false;
  onLaunches(() => { look(); if (!once && allLaunches().length) { once = true; setTimeout(() => { late().catch(() => {}); }, 4000); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) shut(); else { start(); look(); } });
  window.addEventListener('pagehide', () => shut()); window.addEventListener('pageshow', () => { if (!from) start(); });
  const soon = () => setTimeout(moved, 0); for (const e of ['hashchange', 'popstate', 'click']) window.addEventListener(e, soon);   // every way to another page is a tap, a key or the browser's Back
  window.addEventListener('keyup', soon);
}
