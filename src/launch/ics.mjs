// How an Apogee launch looks in someone's own calendar (Apple, Google, Outlook), as iCalendar (RFC 5545 / 7986).
// Shared by the hourly job (subscription feeds in public/cal/) and the page (one launch at a time).
//
// The design, in short:
//   Title      "NROL-53 · Falcon 9" (mission first: it is what a week view has room for); a launch with no named
//              payload is "Long March 4B launch · CASC"; crewed flights say so: "Crew-12 · Falcon 9 · crewed".
//   When       T-0 to the end of the window (at least 30 minutes, so it can be seen in a day view).
//              A time that is only known to the hour is still timed but tentative; a day becomes an all-day event
//              called "NET · ..."; anything vaguer (month, quarter, year) never goes in a calendar.
//   Alerts     only when the time is firm (Go, to the minute): at the webcast start and 10 minutes before liftoff.
//              No alarm at 3 a.m. for a rocket that isn't flying.
//   After      the title gains the outcome: "Launched · ...", "Failure · ...", "Scrubbed · ..." when it moves to TBD.
//   Busy       never: launches don't block your time (TRANSP:TRANSPARENT).
//   Colour     spring green where the calendar honours it (COLOR, X-APPLE-CALENDAR-COLOR).
//   One UID per launch, and SEQUENCE counts its moves, so updates replace rather than duplicate.

import { detectScrub, historyEntry, seqOf } from './pack.mjs';

export const SITE = 'https://ixora-studios.github.io/Apogee/';
const OUTCOME = { Success: 'Launched', Failure: 'Failure', 'Partial Failure': 'Partial failure', 'In Flight': 'In flight' };
const FIRM = new Set(['SEC', 'MIN']), TIMED = new Set(['SEC', 'MIN', 'HR']), DAYISH = new Set(['DAY', 'AM', 'PM']);
const VAGUE = new Set(['WK', 'WEEK', 'M', 'MON', 'MONTH', 'Q', 'QTR', 'Q1', 'Q2', 'Q3', 'Q4', 'QUARTER', 'H1', 'H2', 'HALF', 'Y', 'YR', 'YEAR', 'FY', 'DEC', 'DECADE', 'TBD', 'NET']);
const normPrec = p => (typeof p === 'string' ? p.trim().toUpperCase() : '');
// Any non-empty precision outside TIMED and DAYISH (including Launch Library's vague codes and unknown codes) counts as vague.
const isVaguePrec = p => { const P = normPrec(p); return !!P && (VAGUE.has(P) || (!TIMED.has(P) && !DAYISH.has(P))); };

function hadCalendarTime(entry) {
  if (!entry || !Array.isArray(entry.seen)) return false;
  return entry.seen.some(r => {
    if (!Array.isArray(r)) return false;
    const P = normPrec(r[2]);
    return !P || TIMED.has(P) || DAYISH.has(P);
  });
}

function resolveScrub(l, opts) {
  if (!opts) return null;
  if (opts.scrub !== undefined) return opts.scrub;
  const entry = opts.entry || (opts.history ? historyEntry(opts.history, l.id) : null);
  return entry ? detectScrub(l, entry, opts.now ?? Date.now()) : null;
}

/** "Falcon 9 Block 5" reads as Falcon 9 in a title */
export const shortRocket = r => (r || '').replace(/\s+Block\s*\d+[A-Z]?$/i, '').replace(/\s+v1\.\d.*$/i, '').trim();
export const plainMission = l => !l.mission || /unknown|undisclosed|^tbd$|classified payload/i.test(l.mission);

export function eventTitle(l) {
  const rk = shortRocket(l.rocket || (l.name || '').split('|')[0].trim()) || 'Launch';
  if (/starship/i.test(rk) && /flight\s*\d+/i.test(l.mission || '')) return `Starship ${l.mission.match(/flight\s*\d+/i)[0].replace(/flight/i, 'Flight')}`;
  let t = plainMission(l) ? `${rk} launch · ${l.providerAbbr || l.provider || ''}`.replace(/ · $/, '') : `${l.mission} · ${rk}`;
  if (l.crewed && !/crew/i.test(t)) t += ' · crewed';
  return t;
}

/** null when the date is too vague for a calendar (unless it previously had a calendar time or scrubbed to a vague date) */
export function eventTimes(l, opts) {
  const t = Date.parse(l.net); if (!isFinite(t)) return null;
  const P = normPrec(l.prec);
  if (!P || TIMED.has(P)) {
    const ws = Date.parse(l.winStart), we = Date.parse(l.winEnd);
    const isFirmPrec = FIRM.has(P);
    // Firm precisions (SEC/MIN) start at T-0 so the -10 min alarm is right; HR keeps starting at the window.
    const start = !isFirmPrec && isFinite(ws) && Math.abs(ws - t) < 6 * 3600e3 ? Math.min(ws, t) : t;
    const end = Math.max(start + 30 * 60e3, isFinite(we) && we > start && we - start < 12 * 3600e3 ? we : 0);
    return { allDay: false, start, end, firm: isFirmPrec && l.status === 'Go', tentative: !(OUTCOME[l.status] || isFirmPrec && (l.status === 'Go' || l.status === 'Hold')) };
  }
  if (DAYISH.has(P)) return { allDay: true, start: t, end: t + 86400e3, firm: false, tentative: !OUTCOME[l.status] };
  if (isVaguePrec(P) && opts) {
    const entry = opts.entry || (opts.history ? historyEntry(opts.history, l.id) : null);
    const sc = resolveScrub(l, opts);
    if (opts.keepVague || sc || hadCalendarTime(entry)) {
      return { allDay: true, start: t, end: t + 86400e3, firm: false, tentative: true, vague: true };
    }
  }
  return null;
}

export function eventSummary(l, opts) {
  const base = eventTitle(l), tm = eventTimes(l, opts);
  if (OUTCOME[l.status]) return `${OUTCOME[l.status]} · ${base}`;
  const sc = resolveScrub(l, opts);
  if (sc) return `${sc.kind === 'recycle' ? 'Recycled' : 'Scrubbed'} · ${base}`;
  if (l.status === 'Hold') return `Hold · ${base}`;
  if (tm && tm.allDay) return `NET · ${base}`;
  return base;
}

const pad2 = n => String(n).padStart(2, '0');
const utc = ms => { const d = new Date(ms); return `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`; };
const ymd = ms => { const d = new Date(ms); return `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}`; };
const hm = ms => { const d = new Date(ms); return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`; };
const day = ms => new Date(ms).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const esc = s => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

// fold to 75 octets (UTF-8 aware), as RFC 5545 asks
function fold(line) {
  const enc = new TextEncoder(); if (enc.encode(line).length <= 75) return line;
  const out = []; let cur = '', n = 0;
  for (const ch of line) { const b = enc.encode(ch).length; if (n + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; n = 0; } cur += ch; n += b; }
  out.push(cur); return out.join('\r\n ');
}

export function launchUrl(l) { return `${SITE}#launch/${l.id}`; }

export function eventDescription(l, opts) {
  const tm = eventTimes(l, opts), t = Date.parse(l.net), lines = [];
  if (tm && !tm.allDay) {
    const w = isFinite(Date.parse(l.winStart)) && isFinite(Date.parse(l.winEnd)) && l.winStart !== l.winEnd ? ` · window ${hm(Date.parse(l.winStart))}–${hm(Date.parse(l.winEnd))} UTC` : '';
    lines.push(`Liftoff (T-0): ${day(t)} ${hm(t)} UTC${normPrec(l.prec) === 'HR' ? ', to the hour' : ''}${w}`);
  } else if (tm) lines.push(`Liftoff: no earlier than ${day(t)} (time not set yet)`);
  if (l.statusName) lines.push(`Status: ${l.statusName}${l.probability != null ? ` · ${l.probability}% weather go` : ''}`);
  const v = (l.vids || [])[0]; if (v) lines.push(`Webcast: ${v.url}${v.start ? ` (starts ${hm(Date.parse(v.start))} UTC)` : ''}`);
  const b = (l.boosters || [])[0];
  if (b && b.serial) lines.push(`Booster ${b.serial}${b.flight ? ` · flight ${b.flight}` : ''}${b.landing && b.landing.attempt ? (/catch|tower/i.test((b.landing.kindAbbr || '') + (b.landing.whereAbbr || '')) ? ' · tower catch' : ` · lands on ${b.landing.whereAbbr || b.landing.where || ''}`.trimEnd()) : b.landing ? ' · expended' : ''}`);
  if (l.crew && l.crew.length) lines.push(`Crew: ${l.crew.map(c => c.name).join(', ')}`);
  const who = (l.customers || []).filter(x => x && x !== l.provider).slice(0, 2).join(', ');
  if (l.orbitName || who) lines.push([l.orbitName && l.orbitName !== 'Unknown' ? `Orbit: ${l.orbitName}` : '', who ? `for ${who}` : ''].filter(Boolean).join(' · '));
  lines.push('', `Times move. Live countdown and flight plan: ${launchUrl(l)}`, 'Apogee by IXORA · data: Launch Library 2 (The Space Devs)');
  return lines.filter(x => x !== null).join('\n');
}

export function eventLocation(l) {
  const site = (l.site || '').split(',').slice(0, 2).join(',').trim();
  return [l.pad, site].filter(Boolean).join(', ');
}

/** VEVENT lines for one launch; seq = how many times it has moved */
export function vevent(l, { seq = 0, stamp = Date.now(), alarms = true, scrub, entry, history, keepVague } = {}) {
  const opts = { scrub, entry, history, now: stamp, keepVague };
  const sc = resolveScrub(l, opts);
  const resolved = { ...opts, scrub: sc };
  const tm = eventTimes(l, resolved); if (!tm) return null;
  const L = ['BEGIN:VEVENT', `UID:${l.id}@apogee.ixora`, `DTSTAMP:${utc(stamp)}`, `SEQUENCE:${seq}`];
  if (l.updated && isFinite(Date.parse(l.updated))) L.push(`LAST-MODIFIED:${utc(Date.parse(l.updated))}`);
  if (tm.allDay) L.push(`DTSTART;VALUE=DATE:${ymd(tm.start)}`, `DTEND;VALUE=DATE:${ymd(tm.end)}`);
  else L.push(`DTSTART:${utc(tm.start)}`, `DTEND:${utc(tm.end)}`);
  L.push(`SUMMARY:${esc(eventSummary(l, resolved))}`, `DESCRIPTION:${esc(eventDescription(l, resolved))}`, `LOCATION:${esc(eventLocation(l))}`);
  if (l.lat != null && l.lon != null) L.push(`GEO:${l.lat.toFixed(5)};${l.lon.toFixed(5)}`);
  L.push(`URL:${launchUrl(l)}`, `CATEGORIES:${esc(['Launch', l.providerAbbr || l.provider].filter(Boolean).join(','))}`.replace(/\\,/g, ','));
  L.push('TRANSP:TRANSPARENT', `STATUS:${l.status === 'Failure' && !isFinite(Date.parse(l.net)) ? 'CANCELLED' : tm.tentative ? 'TENTATIVE' : 'CONFIRMED'}`, 'CLASS:PUBLIC', 'COLOR:springgreen');
  if (alarms && tm.firm && !OUTCOME[l.status]) {
    const v = (l.vids || [])[0], ws = v && v.start ? Date.parse(v.start) : NaN, lead = isFinite(ws) ? Math.round((tm.start - ws) / 60000) : 0;
    if (lead >= 3 && lead <= 120) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(`Webcast starting: ${eventTitle(l)}`)}`, `TRIGGER:-PT${lead}M`, 'END:VALARM');
    L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(`Liftoff in 10 minutes: ${eventTitle(l)}`)}`, 'TRIGGER:-PT10M', 'END:VALARM');
  }
  L.push('END:VEVENT');
  return L;
}

/** a subscription feed (named, colour, refresh hints) or, with single, one event to import into an existing calendar */
export function calendar(events, { name = 'Apogee · launches', desc = 'Rocket launches from Apogee by IXORA. Times move; this calendar moves with them.', method = 'PUBLISH', refresh = 'PT1H', single = false } = {}) {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//IXORA//Apogee//EN', 'CALSCALE:GREGORIAN', `METHOD:${method}`];
  if (!single) L.push(`X-WR-CALNAME:${esc(name)}`, `NAME:${esc(name)}`, `X-WR-CALDESC:${esc(desc)}`, `DESCRIPTION:${esc(desc)}`, 'X-WR-TIMEZONE:UTC',
    'X-APPLE-CALENDAR-COLOR:#3FE08A', 'COLOR:springgreen', `REFRESH-INTERVAL;VALUE=DURATION:${refresh}`, `X-PUBLISHED-TTL:${refresh}`, `SOURCE;VALUE=URI:${SITE}`);
  for (const e of events) if (e) L.push(...e);
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}

/** "Open in Google Calendar" link: a one-off copy that does not follow later moves */
export function googleTemplate(l, opts) {
  const tm = eventTimes(l, opts); if (!tm) return null;
  const dates = tm.allDay ? `${ymd(tm.start)}/${ymd(tm.end)}` : `${utc(tm.start)}/${utc(tm.end)}`;
  const q = new URLSearchParams({ action: 'TEMPLATE', text: eventSummary(l, opts), dates, details: eventDescription(l, opts), location: eventLocation(l) });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

/** The same event as a Google Calendar API resource (for the optional two-way sync) */
export function googleEvent(l, seq = 0, opts) {
  const tm = eventTimes(l, opts); if (!tm) return null;
  const when = ms => tm.allDay ? { date: new Date(ms).toISOString().slice(0, 10) } : { dateTime: new Date(ms).toISOString(), timeZone: 'UTC' };
  const reminders = [];
  if (tm.firm && !OUTCOME[l.status]) { reminders.push({ method: 'popup', minutes: 10 }); const v = (l.vids || [])[0], ws = v && v.start ? Date.parse(v.start) : NaN, lead = isFinite(ws) ? Math.round((tm.start - ws) / 60000) : 0; if (lead >= 3 && lead <= 120 && lead !== 10) reminders.push({ method: 'popup', minutes: lead }); }
  return {
    id: googleId(l), summary: eventSummary(l, opts), description: eventDescription(l, opts), location: eventLocation(l), start: when(tm.start), end: when(tm.end),
    transparency: 'transparent', colorId: '2', sequence: seq, status: tm.tentative ? 'tentative' : 'confirmed', source: { title: 'Apogee', url: launchUrl(l) },
    reminders: { useDefault: false, overrides: reminders }, extendedProperties: { private: { apogee: l.id } },
  };
}
/** Google event ids use base32hex (0-9, a-v); a launch's UUID is hex, so it fits as it is */
export const googleId = l => 'apg' + String(l.id).toLowerCase().replace(/[^0-9a-f]/g, '');

/** De-duplicate launches by ID, preferring a terminal outcome or newer `updated` timestamp while preserving order. */
export function dedupeLaunches(launches) {
  const byId = new Map(), order = [];
  for (const l of launches || []) {
    if (!l || !l.id) continue;
    const prev = byId.get(l.id);
    if (!prev) { byId.set(l.id, l); order.push(l.id); continue; }
    const prevDone = !!OUTCOME[prev.status], curDone = !!OUTCOME[l.status];
    const prevUp = Date.parse(prev.updated || ''), curUp = Date.parse(l.updated || '');
    if ((!prevDone && curDone) || (prevDone === curDone && isFinite(curUp) && (!isFinite(prevUp) || curUp > prevUp))) {
      byId.set(l.id, l);
    }
  }
  return order.map(id => byId.get(id));
}

export function feedFor(name, desc, launches, history, stamp = Date.now()) {
  const unique = dedupeLaunches(launches);
  return calendar(unique.map(l => {
    const entry = historyEntry(history, l.id);
    return vevent(l, { seq: seqOf(entry), stamp, entry, history });
  }), { name, desc });
}
