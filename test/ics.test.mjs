// Calendar feeds: a wrong time here puts a launch in thousands of calendars at the wrong hour.
import { describe, it, expect } from 'vitest';
import { eventTimes, eventTitle, eventSummary, vevent, calendar, feedFor, googleEvent, shortRocket } from '../src/launch/ics.mjs';

const base = { id: 'abc-123', name: 'Falcon 9 | Starlink', mission: 'Starlink Group 15-21', rocket: 'Falcon 9 Block 5', provider: 'SpaceX', providerAbbr: 'SpX', lat: 28.56, lon: -80.58, site: 'Cape Canaveral', pad: 'SLC-40' };
const at = (net, prec, status, extra = {}) => ({ ...base, net, prec, status, ...extra });

describe('eventTimes', () => {
  it('a timed launch gets at least a half-hour slot from its window', () => {
    const t = eventTimes(at('2026-12-20T20:45:00Z', 'SEC', 'Go', { winStart: '2026-12-20T20:45:00Z', winEnd: '2026-12-21T00:45:00Z' }));
    expect(new Date(t.start).toISOString()).toBe('2026-12-20T20:45:00.000Z');
    expect(new Date(t.end).toISOString()).toBe('2026-12-21T00:45:00.000Z');
    expect(t).toMatchObject({ allDay: false, firm: true, tentative: false });
  });
  it('an instantaneous window still lasts 30 minutes', () => {
    const t = eventTimes(at('2026-12-20T20:45:00Z', 'MIN', 'Go'));
    expect(t.end - t.start).toBe(30 * 60e3);
  });
  it('a launch known only to the day is all-day and tentative', () => expect(eventTimes(at('2026-12-20T00:00:00Z', 'DAY', 'TBD'))).toMatchObject({ allDay: true, tentative: true }));
  it('a month or a quarter is too vague for a calendar', () => {
    expect(eventTimes(at('2027-03-01T00:00:00Z', 'M', 'TBD'))).toBeNull();
    expect(eventTimes(at('2027-01-01T00:00:00Z', 'Q1', 'TBD'))).toBeNull();
  });
  it('no time at all is no event', () => expect(eventTimes(at('soon', 'SEC', 'Go'))).toBeNull());
});

describe('titles', () => {
  it('drops the block number', () => expect(shortRocket('Falcon 9 Block 5')).toBe('Falcon 9'));
  it('reads mission · rocket', () => expect(eventTitle(at('2026-12-20T20:45:00Z', 'SEC', 'Go'))).toBe('Starlink Group 15-21 · Falcon 9'));
  it('Starship flights by number', () => expect(eventTitle({ rocket: 'Starship', mission: 'Flight 16' })).toBe('Starship Flight 16'));
  it('says how it went once it has', () => expect(eventSummary(at('2026-12-01T20:45:00Z', 'SEC', 'Success'))).toMatch(/^Launched · /));
});

describe('vevent and calendar', () => {
  const ev = vevent(at('2026-12-20T20:45:00Z', 'SEC', 'Go'), { seq: 3, stamp: Date.UTC(2026, 11, 19) });
  it('writes UTC times, a stable UID and the sequence', () => {
    expect(ev).toContain('DTSTART:20261220T204500Z');
    expect(ev).toContain('UID:abc-123@apogee.ixora');
    expect(ev).toContain('SEQUENCE:3');
    expect(ev).toContain('STATUS:CONFIRMED');
  });
  it('adds the ten-minute alarm only to a firm launch', () => {
    expect(ev.join('\n')).toMatch(/TRIGGER:-PT10M/);
    expect(vevent(at('2026-12-20T20:45:00Z', 'HR', 'TBC')).join('\n')).not.toMatch(/VALARM/);
  });
  it('escapes commas and semicolons', () => {
    const e = vevent(at('2026-12-20T20:45:00Z', 'SEC', 'Go', { mission: 'A, B; C' })).find(l => l.startsWith('SUMMARY:'));
    expect(e).toBe('SUMMARY:A\\, B\\; C · Falcon 9');
  });
  const cal = calendar([ev], { name: 'Apogee · test' });
  it('uses CRLF and folds long lines to 75 octets', () => {
    expect(cal.endsWith('\r\n')).toBe(true);
    for (const line of cal.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
  it('is one VCALENDAR with the event in it', () => {
    expect(cal.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(cal.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  });
  it('a feed bumps the sequence each time the time or status moved', () => {
    const h = { 'abc-123': { seen: [['t0', 'n1', 'SEC', 'TBC'], ['t1', 'n2', 'SEC', 'TBC'], ['t2', 'n2', 'SEC', 'Go']] } };
    expect(feedFor('x', 'y', [at('2026-12-20T20:45:00Z', 'SEC', 'Go')], h, 0)).toMatch(/SEQUENCE:2/);
  });

  it('a scrubbed launch summary says Scrubbed (or Recycled) using the shared app scrub state', () => {
    const now = Date.parse('2026-12-20T21:20:00Z');
    const l = at('2026-12-21T21:00:00Z', 'MIN', 'TBC');
    const h = {
      v: 1,
      updated: '2026-12-20T21:07:00Z',
      'abc-123': {
        first: '2026-12-20T21:00:00Z',
        seen: [
          ['2026-12-20T20:47:00Z', '2026-12-20T21:00:00Z', 'MIN', 'Go'],
          ['2026-12-20T21:07:00Z', '2026-12-21T21:00:00Z', 'MIN', 'TBC'],
        ],
      },
    };
    expect(eventSummary(l, { history: h, now })).toBe('Scrubbed · Starlink Group 15-21 · Falcon 9');
    const cal = feedFor('x', 'y', [l], h, now);
    expect(cal).toContain('SUMMARY:Scrubbed · Starlink Group 15-21 · Falcon 9');

    // A 3 h move during countdown is Recycled
    const lRec = at('2026-12-21T00:00:00Z', 'MIN', 'TBC');
    const hRec = {
      'abc-123': {
        first: '2026-12-20T21:00:00Z',
        seen: [
          ['2026-12-20T20:47:00Z', '2026-12-20T21:00:00Z', 'MIN', 'Go'],
          ['2026-12-20T21:07:00Z', '2026-12-21T00:00:00Z', 'MIN', 'TBC'],
        ],
      },
    };
    expect(eventSummary(lRec, { history: hRec, now })).toBe('Recycled · Starlink Group 15-21 · Falcon 9');
  });

  it('a scrub to "March" (or a quarter) keeps a tentative all-day placeholder instead of disappearing', () => {
    const now = Date.parse('2026-12-20T21:20:00Z');
    const lMarch = at('2027-03-01T00:00:00Z', 'M', 'TBD');
    const h = {
      v: 1,
      updated: '2026-12-20T21:07:00Z',
      'abc-123': {
        first: '2026-12-20T21:00:00Z',
        seen: [
          ['2026-12-20T20:47:00Z', '2026-12-20T21:00:00Z', 'MIN', 'Go'],
          ['2026-12-20T21:07:00Z', '2027-03-01T00:00:00Z', 'M', 'TBD'],
        ],
      },
    };
    const cal = feedFor('x', 'y', [lMarch], h, now);
    expect(cal.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(cal).toContain('DTSTART;VALUE=DATE:20270301');
    expect(cal).toContain('DTEND;VALUE=DATE:20270302');
    expect(cal).toContain('STATUS:TENTATIVE');
    expect(cal).toContain('SUMMARY:Scrubbed · Starlink Group 15-21 · Falcon 9');
    expect(cal).not.toContain('BEGIN:VALARM');

    // Even after the 18 h scrub label expires, it still stays a tentative placeholder rather than vanishing
    const later = Date.parse('2026-12-23T12:00:00Z');
    const calLater = feedFor('x', 'y', [lMarch], h, later);
    expect(calLater.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(calLater).toContain('STATUS:TENTATIVE');
    expect(calLater).toContain('SUMMARY:NET · Starlink Group 15-21 · Falcon 9');
  });

  it('duplicate launch IDs produce a single VEVENT (preferring terminal outcome)', () => {
    const up = at('2026-12-20T20:45:00Z', 'SEC', 'Go', { updated: '2026-12-20T20:40:00Z' });
    const done = at('2026-12-20T20:45:00Z', 'SEC', 'Success', { updated: '2026-12-20T21:00:00Z' });
    const cal = feedFor('x', 'y', [up, done], {}, Date.parse('2026-12-20T21:05:00Z'));
    expect(cal.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(cal).toContain('SUMMARY:Launched · Starlink Group 15-21 · Falcon 9');
  });

  it('SEQUENCE is monotonic across > 40 updates and history merges', async () => {
    const { updateHistory, mergeHistory, seqOf } = await import('../src/launch/pack.mjs');
    let h = {};
    let prevSeq = -1;
    const baseMs = Date.parse('2026-12-01T00:00:00Z');
    for (let i = 0; i < 50; i++) {
      const obs = new Date(baseMs + i * 3600e3).toISOString();
      const net = new Date(baseMs + (100 + i) * 3600e3).toISOString();
      h = updateHistory(h, [at(net, 'MIN', 'TBC')], obs);
      const s = seqOf(h['abc-123']);
      expect(s).toBeGreaterThanOrEqual(prevSeq);
      prevSeq = s;
    }
    expect(h['abc-123'].seen).toHaveLength(40);
    expect(prevSeq).toBe(49);

    // Merging with an older copy that has a lower seq never lowers SEQUENCE
    const older = { v: 1, updated: '2026-12-01T02:00:00Z', 'abc-123': { first: '2026-12-05T04:00:00Z', seen: [['2026-12-01T00:00:00Z', '2026-12-05T04:00:00Z', 'MIN', 'TBC']], seq: 0 } };
    const merged = mergeHistory(older, h);
    expect(seqOf(merged['abc-123'])).toBe(49);
    expect(feedFor('x', 'y', [at('2026-12-07T06:00:00Z', 'MIN', 'TBC')], merged, baseMs + 50 * 3600e3)).toMatch(/SEQUENCE:49/);
  });
});

describe('Findings 6, 18 & 19: vague precisions, firm T-0 start/alarm, and precision SEQUENCE bumps', () => {
  it('Finding 6: AM/PM count as a day, and every vague or unknown precision keeps one event after a scrub', () => {
    // AM and PM count as all-day tentative events directly (upper or lower case)
    for (const p of ['AM', 'PM', 'am', 'pm']) {
      expect(eventTimes(at('2026-12-20T00:00:00Z', p, 'TBC'))).toMatchObject({ allDay: true, firm: false, tentative: true });
    }

    const now = Date.parse('2026-12-20T21:20:00Z');
    const later = Date.parse('2026-12-24T12:00:00Z');
    const vaguePrecs = ['WK', 'wk', 'H1', 'h1', 'H2', 'h2', 'Y', 'y', 'YEAR', 'year', 'FY', 'fy', 'DEC', 'dec', 'M', 'MON', 'Q', 'Q1', 'QTR', 'SPRING', 'UNKNOWN_CODE'];

    for (const p of vaguePrecs) {
      const target = at('2027-06-01T00:00:00Z', p, 'TBD');
      // Fresh vague/unknown precision still stays out of a calendar
      expect(eventTimes(target), `fresh ${p} should be null`).toBeNull();

      // After a scrub from MIN/Go (or AM/TBC), it keeps one tentative all-day event (and still keeps it after 18 h)
      const h = {
        v: 1,
        updated: '2026-12-20T21:07:00Z',
        'abc-123': {
          first: '2026-12-20T21:00:00Z',
          seen: [
            ['2026-12-20T20:47:00Z', '2026-12-20T21:00:00Z', 'MIN', 'Go'],
            ['2026-12-20T21:07:00Z', '2027-06-01T00:00:00Z', p, 'TBD'],
          ],
          seq: 1,
        },
      };
      const cal = feedFor('x', 'y', [target], h, now);
      expect(cal.match(/BEGIN:VEVENT/g), `scrubbed ${p} should emit 1 VEVENT`).toHaveLength(1);
      expect(cal).toContain('DTSTART;VALUE=DATE:20270601');
      expect(cal).toContain('STATUS:TENTATIVE');

      const calLater = feedFor('x', 'y', [target], h, later);
      expect(calLater.match(/BEGIN:VEVENT/g), `settled ${p} should still emit 1 VEVENT`).toHaveLength(1);
      expect(calLater).toContain('STATUS:TENTATIVE');

      const g = googleEvent(target, 1, { history: h, now });
      expect(g, `googleEvent for ${p}`).not.toBeNull();
      expect(g.start.date).toBe('2027-06-01');
    }

    // AM/PM after a scrub also keeps one event
    for (const p of ['AM', 'PM']) {
      const target = at('2026-12-22T00:00:00Z', p, 'TBD');
      const h = {
        v: 1,
        updated: '2026-12-20T21:07:00Z',
        'abc-123': {
          first: '2026-12-20T21:00:00Z',
          seen: [
            ['2026-12-20T20:47:00Z', '2026-12-20T21:00:00Z', 'MIN', 'Go'],
            ['2026-12-20T21:07:00Z', '2026-12-22T00:00:00Z', p, 'TBD'],
          ],
          seq: 1,
        },
      };
      const cal = feedFor('x', 'y', [target], h, now);
      expect(cal.match(/BEGIN:VEVENT/g)).toHaveLength(1);
      expect(cal).toContain('DTSTART;VALUE=DATE:20261222');
    }
  });

  it('Finding 18: firm (SEC/MIN) 14:00 T-0 in a 12:00-16:00 window starts at 14:00 with alarm at 13:50; HR still starts at 12:00', () => {
    for (const p of ['MIN', 'SEC']) {
      const l = at('2026-12-20T14:00:00Z', p, 'Go', {
        winStart: '2026-12-20T12:00:00Z',
        winEnd: '2026-12-20T16:00:00Z',
      });
      const tm = eventTimes(l);
      expect(new Date(tm.start).toISOString()).toBe('2026-12-20T14:00:00.000Z');
      expect(new Date(tm.end).toISOString()).toBe('2026-12-20T16:00:00.000Z');
      // 10-minute alarm relative to DTSTART (14:00) lands at 13:50
      expect(new Date(tm.start - 10 * 60e3).toISOString()).toBe('2026-12-20T13:50:00.000Z');

      const ev = vevent(l, { stamp: Date.UTC(2026, 11, 19) });
      expect(ev).toContain('DTSTART:20261220T140000Z');
      expect(ev).toContain('DTEND:20261220T160000Z');
      expect(ev).toContain('TRIGGER:-PT10M');

      const g = googleEvent(l, 0);
      expect(g.start.dateTime).toBe('2026-12-20T14:00:00.000Z');
      expect(g.end.dateTime).toBe('2026-12-20T16:00:00.000Z');
      expect(g.reminders.overrides).toContainEqual({ method: 'popup', minutes: 10 });

      // Window ending less than 30 min after T-0 still extends to T-0 + 30 min
      const shortWin = eventTimes(at('2026-12-20T14:00:00Z', p, 'Go', {
        winStart: '2026-12-20T12:00:00Z',
        winEnd: '2026-12-20T14:15:00Z',
      }));
      expect(new Date(shortWin.start).toISOString()).toBe('2026-12-20T14:00:00.000Z');
      expect(new Date(shortWin.end).toISOString()).toBe('2026-12-20T14:30:00.000Z');
    }

    // HR keeps starting at the launch window
    const hr = eventTimes(at('2026-12-20T14:00:00Z', 'HR', 'TBC', {
      winStart: '2026-12-20T12:00:00Z',
      winEnd: '2026-12-20T16:00:00Z',
    }));
    expect(new Date(hr.start).toISOString()).toBe('2026-12-20T12:00:00.000Z');
    expect(new Date(hr.end).toISOString()).toBe('2026-12-20T16:00:00.000Z');
  });

  it('Finding 19: DAY to MIN at the same time raises SEQUENCE by one, and SEQUENCE never falls for stored history', async () => {
    const { updateHistory, mergeHistory, seqOf } = await import('../src/launch/pack.mjs');
    const net = '2026-12-20T14:00:00Z';

    // DAY -> MIN at the exact same NET and status raises SEQUENCE by 1
    let h = updateHistory({}, [at(net, 'DAY', 'TBC')], '2026-12-18T00:00:00Z');
    expect(seqOf(h['abc-123'])).toBe(0);
    h = updateHistory(h, [at(net, 'MIN', 'TBC')], '2026-12-19T00:00:00Z');
    expect(seqOf(h['abc-123'])).toBe(1);
    expect(feedFor('x', 'y', [at(net, 'MIN', 'TBC')], h, Date.parse('2026-12-19T01:00:00Z'))).toMatch(/SEQUENCE:1/);

    // Repeat unchanged observation does not bump SEQUENCE again
    h = updateHistory(h, [at(net, 'MIN', 'TBC')], '2026-12-19T02:00:00Z');
    expect(seqOf(h['abc-123'])).toBe(1);

    // History written by the previous version (seq: 0 despite a DAY -> MIN row) jumps up once to 1 and never falls
    const legacyPrec = {
      v: 1,
      updated: '2026-12-19T00:00:00Z',
      'abc-123': {
        first: net,
        seen: [
          ['2026-12-18T00:00:00Z', net, 'DAY', 'TBC'],
          ['2026-12-19T00:00:00Z', net, 'MIN', 'TBC'],
        ],
        lastSeen: '2026-12-19T00:00:00Z',
        seq: 0,
      },
    };
    const upgraded = updateHistory(legacyPrec, [at(net, 'MIN', 'TBC')], '2026-12-19T03:00:00Z');
    expect(seqOf(upgraded['abc-123'])).toBe(1);
    const stable = updateHistory(upgraded, [at(net, 'MIN', 'TBC')], '2026-12-19T04:00:00Z');
    expect(seqOf(stable['abc-123'])).toBe(1);

    // History written by the current version with a higher stored seq (e.g. after 40-row trim) never falls
    const trimmedLegacy = {
      v: 1,
      updated: '2026-12-19T00:00:00Z',
      'abc-123': {
        first: net,
        seen: [
          ['2026-12-18T00:00:00Z', net, 'DAY', 'TBC'],
          ['2026-12-19T00:00:00Z', net, 'MIN', 'TBC'],
        ],
        lastSeen: '2026-12-19T00:00:00Z',
        seq: 45,
      },
    };
    expect(seqOf(trimmedLegacy['abc-123'])).toBe(45);
    const nextTrimmed = updateHistory(trimmedLegacy, [at(net, 'MIN', 'TBC')], '2026-12-19T05:00:00Z');
    expect(seqOf(nextTrimmed['abc-123'])).toBe(45);
    const mergedTrimmed = mergeHistory(trimmedLegacy, upgraded);
    expect(seqOf(mergedTrimmed['abc-123'])).toBe(45);
    const bumpedTrimmed = updateHistory(nextTrimmed, [at(net, 'SEC', 'TBC')], '2026-12-19T06:00:00Z');
    expect(seqOf(bumpedTrimmed['abc-123'])).toBe(46);
  });
});
