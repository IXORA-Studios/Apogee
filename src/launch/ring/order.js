// What stands on the ring: the launches whose day is known, in the order they leave, with the last one flown (its place
// is empty). Pure: hand it the lists and the time.
import { SHAPE, shapeOf } from './shapes.js';

const DAY = 864e5, HOUR = 36e5, MAX = 40;
export const DONE = new Set(['Success', 'Failure', 'Partial Failure']);
const DAYP = new Set(['DAY', 'AM', 'PM']), TIMED = new Set(['SEC', 'MIN', 'HR']);
// how much room the drawn rockets need to either side, in metres
const ROOM = { starship: 5.4, sls: 8.6, heavy: 6.8, falcon9: 2.6, lm2c: 2.4, lm4b: 2.4, lm12: 2.8, h330: 2.8, h322: 5.2, atlas: 3.5, sd3: 1.9, electron: 1.1, kairos: 1.1, epsilon: 1.9, alpha: 1.4 };

/** the outline for a rocket: a drawn one ({ k }), or height, width and boosters to make one from ({ made }) */
export function outlineOf(l) {
  const f = shapeOf(l.rocket || ''); if (f && f.k) return { k: f.k, h: SHAPE[f.k][2], r: ROOM[f.k] || 3 };
  const known = l.rocketStats && l.rocketStats.height, s = (f && f.s) || [known >= 8 && known <= 130 ? known : 45, 3.35];
  return { made: s, h: s[0], r: Math.max(1.1, Math.min(8, (s[1] + 2 * (s[2] || 0)) * .75)) };
}

/** go: a time, and the word that it is on · hold: waiting, or scrubbed · soft: neither yet */
export function stateOf(l, status) {
  if (status.cut === 'amb') return 2;
  if (status.live) return 1;
  return l.status === 'Go' && TIMED.has(l.prec) && !status.pending ? 1 : 0;
}

/**
 * @param {any[]} list upcoming launches @param {any[]} recent flown ones
 * @param {(l: any, now: number) => any} statusOf what the app says about a launch
 * @returns {{ items: any[], rest: number }} rest: how many more have no day yet, or no room
 */
export function ringOf(list, recent, statusOf, now = Date.now()) {
  const seen = new Set(), dated = l => (TIMED.has(l.prec) || DAYP.has(l.prec)) && isFinite(Date.parse(l.net));
  const one = l => { if (seen.has(l.id)) return null; seen.add(l.id); const st = statusOf(l, now); return { id: l.id, l, t: Date.parse(l.net), gone: DONE.has(l.status), st, state: stateOf(l, st), day: DAYP.has(l.prec), ...outlineOf(l) }; };
  // something still on the list long after its time, without a result, doesn't stand in front of the next one forever
  const up = list.filter(l => dated(l) && (DONE.has(l.status) ? now - Date.parse(l.net) < 12 * HOUR : Date.parse(l.net) > now - 2 * DAY));
  const past = recent.filter(l => dated(l) && DONE.has(l.status)).sort((a, b) => Date.parse(b.net) - Date.parse(a.net)).slice(0, 1);
  const all = [...up, ...past].map(one).filter(Boolean).sort((a, b) => a.t - b.t);
  const items = all.slice(0, MAX); let s = 0;
  // the gap between two grows with the time between them, but slowly: a quiet fortnight is still one step away
  items.forEach((o, i) => { if (i) s += 34 + 17 * Math.log1p(Math.max(0, o.t - items[i - 1].t) / HOUR / 8) + o.r + items[i - 1].r; o.s = s; });
  const undone = list.filter(l => !DONE.has(l.status)).length, standing = items.filter(o => !o.gone).length;
  return { items, rest: Math.max(0, undone - standing) };
}

/** the one that leaves next */
export function nextOn(items, now = Date.now()) { const i = items.findIndex(o => !o.gone && (o.t > now - HOUR || o.st.live)); return i < 0 ? Math.max(0, items.length - 1) : i; }

/** where a moment lies along the ring */
export function placeOf(items, t) {
  if (!items.length) return 0; const a = items[0], z = items[items.length - 1]; if (t <= a.t) return a.s - (a.t - t) / DAY * 26;
  for (let i = 1; i < items.length; i++) if (t <= items[i].t) { const p = items[i - 1], q = items[i]; return q.t === p.t ? q.s : p.s + (q.s - p.s) * (t - p.t) / (q.t - p.t); }
  return z.s + (t - z.t) / DAY * 14;
}
