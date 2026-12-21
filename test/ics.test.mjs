// Calendar feeds: a wrong time here puts a launch in thousands of calendars at the wrong hour.
import { describe, it, expect } from 'vitest';
import { eventTimes, eventTitle, eventSummary, vevent, calendar, feedFor, shortRocket } from '../src/launch/ics.mjs';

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
