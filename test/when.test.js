// @vitest-environment happy-dom
// How a launch's time and status are said in Launches and Explore: precision is never overstated, and a time that has
// passed with no result yet is said to be pending, not upcoming.
import { describe, it, expect } from 'vitest';
import { whenOf, statusOf } from '../src/launch/LaunchesTab.js';

const NOW = Date.parse('2026-12-19T15:00:00Z');
const L = (net, prec, status) => ({ id: 'x', name: 'Test', net, prec, status });

describe('whenOf', () => {
  it('a timed launch shows a 24-hour time and how far off it is', () => {
    const w = whenOf(L('2026-12-20T00:36:00Z', 'SEC', 'Go'), NOW);
    expect(w.big).toMatch(/^\d{2}:\d{2}$/);
    expect(w.rel).toBe('in 9 h 36 min');
  });
  it('a month is said as a month, never as a time', () => {
    const w = whenOf(L('2027-03-01T00:00:00Z', 'M', 'TBD'), NOW);
    expect(w.vague).toBe(true); expect(w.big).toMatch(/2027/);
  });
  it('a quarter as a quarter', () => expect(whenOf(L('2027-04-01T00:00:00Z', 'Q2', 'TBD'), NOW).big).toBe('Q2 2027'));
  it('a day with no time set says so', () => expect(whenOf(L('2026-12-22T00:00:00Z', 'DAY', 'TBD'), NOW)).toMatchObject({ day: true, small: expect.stringMatching(/time not set/) }));
});

describe('statusOf', () => {
  it('results are results', () => {
    expect(statusOf(L('2026-12-18T10:00:00Z', 'SEC', 'Success'), NOW).word).toBe('Success');
    expect(statusOf(L('2026-12-18T10:00:00Z', 'SEC', 'Failure'), NOW).cut).toBe('rose');
  });
  it('a launch whose time passed with no result is pending, not upcoming', () => {
    const s = statusOf(L('2026-12-19T11:00:00Z', 'SEC', 'Go'), NOW);
    expect(s).toMatchObject({ word: 'Result pending', pending: true });
  });
  it('but not in its first quarter hour (it may simply be flying)', () => expect(statusOf(L('2026-12-19T14:50:00Z', 'SEC', 'Go'), NOW).pending).toBeFalsy());
  it('a hold stays a hold', () => expect(statusOf(L('2026-12-19T11:00:00Z', 'SEC', 'Hold'), NOW).word).toBe('Hold'));
  it('in flight is in flight', () => expect(statusOf(L('2026-12-19T14:00:00Z', 'SEC', 'In Flight'), NOW)).toMatchObject({ word: 'In flight', live: true }));
});
