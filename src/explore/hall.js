// Pure presentation data for the Explore rocket hall: turns rocket families and live launches into
// ordered stops with one-line status sentences, facts, and seams. Nothing here touches the DOM or network.
// @ts-ignore plain JS shared with the data job
import { familyOfRocket, orderFamilies } from './families.mjs';
import { statusOf } from '../launch/LaunchesTab.js';

const DONE_STATUS = new Set(['Success', 'Failure', 'Partial Failure']);
const ACTIVE_PAST_STATUS = new Set(['Hold', 'In Flight', 'Deployed']);
const PAST_GRACE_MS = 2 * 3600e3;

const TIMED = new Set(['SEC', 'MIN', 'HR']);
const DAYP = new Set(['DAY', 'AM', 'PM']);
const MONTHP = new Set(['M', 'MON', 'MONTH']);
const SPECIAL_STATUS = new Set(['In flight', 'Hold', 'Scrubbed', 'Recycled']);

const normPrec = p => (typeof p === 'string' ? p.trim().toUpperCase() : '');

function toMs(t) {
  if (typeof t === 'number') {
    if (!Number.isFinite(t)) return NaN;
    return Math.abs(t) < 1e11 ? t * 1000 : t;
  }
  if (typeof t === 'string' && t) return Date.parse(t);
  return NaN;
}

const tzOpt = tz => (tz ? { timeZone: tz } : {});

function yearMonthIn(ms, tz) {
  const parts = new Intl.DateTimeFormat('en-GB', { year: 'numeric', month: 'numeric', ...tzOpt(tz) }).formatToParts(new Date(ms));
  const get = type => Number(parts.find(p => p.type === type)?.value);
  return { y: get('year'), m: get('month') };
}

const fmtWeekdayDayMonth = (ms, tz) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', ...tzOpt(tz) }).format(new Date(ms));
const fmtDayMonth = (ms, tz) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', ...tzOpt(tz) }).format(new Date(ms));
const fmtMonth = (ms, tz) => new Intl.DateTimeFormat('en-GB', { month: 'long', ...tzOpt(tz) }).format(new Date(ms));
const fmtMonthYear = (ms, tz) => new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', ...tzOpt(tz) }).format(new Date(ms));
const fmtTime = (ms, tz) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...tzOpt(tz) }).format(new Date(ms));

function seamFor(st) {
  if (!st) return '';
  if (st.cut === 'lit') return 'live';
  if (st.cut === 'pearl') return 'go';
  if (st.cut === 'amb') return 'hold';
  return '';
}

function lineFor(member, nextLaunch, st, nowMs, tz) {
  const neverFlown = !(member.n > 0);

  if (nextLaunch) {
    if (st && (SPECIAL_STATUS.has(st.word) || st.pending)) return st.word;

    const t = toMs(nextLaunch.net);
    const P = normPrec(nextLaunch.prec);
    const lead = neverFlown ? 'First flight' : 'Flies again';

    if (!Number.isFinite(t)) return neverFlown ? 'Not flown yet' : 'No date yet';
    if (!P || TIMED.has(P)) return `${lead} ${fmtWeekdayDayMonth(t, tz)}, ${fmtTime(t, tz)}`;
    if (DAYP.has(P)) return `${lead} ${fmtWeekdayDayMonth(t, 'UTC')}`;
    if (MONTHP.has(P)) {
      const cur = yearMonthIn(nowMs, tz);
      const tgt = yearMonthIn(t, 'UTC');
      const isThisYear = tgt.y === cur.y;
      const isNextMonth = tgt.y * 12 + tgt.m === cur.y * 12 + cur.m + 1;
      return `${lead} in ${isThisYear || isNextMonth ? fmtMonth(t, 'UTC') : fmtMonthYear(t, 'UTC')}`;
    }
    return neverFlown ? 'Not flown yet' : 'No date yet';
  }

  if (neverFlown) return 'Not flown yet';
  const lastMs = toMs(member.last);
  if (!Number.isFinite(lastMs)) return member.first != null ? `Last flew in ${member.first}` : '';
  const cur = yearMonthIn(nowMs, tz);
  const last = yearMonthIn(lastMs, tz);
  return last.y === cur.y ? `Last flew on ${fmtDayMonth(lastMs, tz)}` : `Last flew in ${fmtMonthYear(lastMs, tz)}`;
}

function factsFor(member) {
  const out = [];
  if (typeof member.n === 'number' && Number.isFinite(member.n) && member.n > 0) {
    out.push(['Launches', member.n.toLocaleString('en')]);
  }
  if (typeof member.first === 'number' && Number.isFinite(member.first)) {
    out.push(['Since', String(member.first)]);
  }
  if (typeof member.h === 'number' && Number.isFinite(member.h) && member.h > 0) {
    out.push(['Height', `${Math.round(member.h)} m`]);
  }
  return out;
}

/**
 * Build ordered Explore rocket-hall stops from rocket families and live launches.
 * Each stop is { id, name, openOn, members: [{ id, name, line, facts, seam, height }] },
 * with members ordered from oldest first flight to newest.
 */
export function hallStops(families, launches, now = Date.now(), opts = {}) {
  const nowMs = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
  const tz = opts && typeof opts.timeZone === 'string' && opts.timeZone ? opts.timeZone : undefined;

  // Soonest active/upcoming launch for each member across all its Launch Library names
  const nextByMember = new Map();
  for (const l of Array.isArray(launches) ? launches : []) {
    if (!l || typeof l !== 'object') continue;
    if (l.status && DONE_STATUS.has(l.status)) continue;
    const t = toMs(l.net);
    if (!Number.isFinite(t)) continue;
    const isPastActive = !!(l.status && ACTIVE_PAST_STATUS.has(l.status));
    const isRecentPast = nowMs - t < PAST_GRACE_MS;
    if (t < nowMs && !isPastActive && !isRecentPast) continue;
    const info = familyOfRocket(l.rocket);
    if (!info) continue;
    const key = info.family + '\0' + info.member;
    const prev = nextByMember.get(key);
    if (!prev || t < prev.t) nextByMember.set(key, { t, launch: l });
  }

  const ordered = orderFamilies(families, launches, nowMs);

  return ordered.map(fam => {
    const members = (fam.members || []).map((m, idx) => ({ m, idx }))
      .sort((a, b) => {
        const af = typeof a.m.first === 'number' && Number.isFinite(a.m.first) ? a.m.first : Infinity;
        const bf = typeof b.m.first === 'number' && Number.isFinite(b.m.first) ? b.m.first : Infinity;
        return af - bf || a.idx - b.idx;
      })
      .map(({ m }) => {
        const hit = nextByMember.get(fam.id + '\0' + m.id);
        const nextLaunch = hit ? hit.launch : null;
        const st = nextLaunch ? statusOf(nextLaunch, nowMs) : null;
        const height = typeof m.h === 'number' && Number.isFinite(m.h) && m.h > 0 ? m.h : null;
        return {
          id: m.id,
          name: m.name,
          line: lineFor(m, nextLaunch, st, nowMs, tz),
          facts: factsFor(m),
          seam: seamFor(st),
          height,
        };
      });

    return {
      id: fam.id,
      name: fam.name,
      openOn: fam.openOn,
      members,
    };
  });
}
