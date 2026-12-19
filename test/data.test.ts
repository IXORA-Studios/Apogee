// @vitest-environment happy-dom
// What the app accepts from its data files: a renamed upstream field must be refused or dropped, never drawn wrong.
import { describe, it, expect, vi } from 'vitest';
import { checkLaunchFile, validLaunch } from '../src/sky/launches';
import { checkSats, SAT_COLS } from '../src/sky/catalog';

vi.spyOn(console, 'warn').mockImplementation(() => {});

describe('launches.json', () => {
  const ok = { id: 'a', name: 'Falcon 9 | X', net: '2026-12-20T20:45:00Z' };
  it('accepts a launch with an id, a name and a time', () => expect(validLaunch(ok)).toBe(true));
  it('drops a launch with no usable time', () => {
    expect(validLaunch({ ...ok, net: 'soon' })).toBe(false);
    expect(validLaunch({ ...ok, net: undefined })).toBe(false);
    expect(validLaunch({ ...ok, id: '' })).toBe(false);
  });
  it('keeps the good launches of a file and counts the rest', () => {
    const r = checkLaunchFile({ v: 2, at: '2026-12-19T15:00:00Z', launches: [ok, { id: 'b' }], recent: [ok, null] });
    expect(r).toMatchObject({ dropped: 2 });
    expect(r!.launches).toHaveLength(1);
  });
  it('refuses a file that is not launches at all', () => {
    expect(checkLaunchFile(null)).toBeNull();
    expect(checkLaunchFile({ at: 'x', results: [] })).toBeNull();
    expect(checkLaunchFile({ launches: [] })).toBeNull();
  });
});

describe('sats.json', () => {
  const row = [25544, 'ISS (ZARYA)', '1998-067A', 1766150000, 15.5, 0.0004, 51.64, 120.1, 80.2, 280.3, 0.0001, 0.00002, 0, 0];
  const file = (sats: unknown[], extra = {}) => ({ at: '2026-12-19T14:00:00Z', groups: ['stations'], cols: SAT_COLS, sats, ...extra });
  it('accepts well-formed rows', () => expect(checkSats(file([row]))!.sats).toHaveLength(1));
  it('refuses a file whose columns moved', () => expect(checkSats(file([row], { cols: [...SAT_COLS].reverse() }))).toBeNull());
  it('drops impossible orbits and short rows', () => {
    const bad = [[...row.slice(0, 5), 1.2, ...row.slice(6)], [...row.slice(0, 4), -1, ...row.slice(5)], row.slice(0, 10), [...row.slice(0, 13), 7]];
    const r = checkSats(file([row, ...bad]))!;
    expect(r.sats).toHaveLength(1); expect(r.dropped).toBe(4);
  });
  it('keeps the source, so sample data can be labelled', () => expect(checkSats(file([row], { src: 'fixture' }))!.src).toBe('fixture'));
});
