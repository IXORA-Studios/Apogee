// The data job's packer: what every launch record in the app is made from.
import { describe, it, expect, vi } from 'vitest';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { dur, familiesOf, packLaunch, updateHistory, mergeHistory, sanitizeHistory, slips, seqOf, HISTORY_VERSION, isValidHistory, isValidHistoryRow } from '../src/launch/pack.mjs';
import { restoreHistory, saveHistory, archive, buildFeedPool, attachMeasuredOrbits, writeLaunches, writeSatCounts } from '../scripts/fetch-data.mjs';

describe('dur (ISO 8601 durations)', () => {
  it('reads days, hours, minutes and seconds', () => {
    expect(dur('P1DT2H3M4S')).toBe(86400 + 7200 + 180 + 4);
    expect(dur('PT38M')).toBe(38 * 60);
    expect(dur('P0D')).toBe(0);
  });
  it('keeps the sign (timeline events before T-0)', () => expect(dur('-PT1H30M')).toBe(-5400));
  it('refuses what is not a duration', () => {
    for (const x of [null, undefined, '', '1 day', 'P', 'PT', 42]) expect(dur(x)).toBeNull();
  });
});

describe('familiesOf', () => {
  it('puts a NASA crew flight on a Falcon 9 in SpaceX, NASA and Crewed', () => {
    const f = familiesOf({ provider: 'SpaceX', rocket: 'Falcon 9', customers: ['National Aeronautics and Space Administration'], crewed: true });
    expect(f).toEqual(expect.arrayContaining(['spacex', 'nasa', 'crewed']));
    expect(f).not.toContain('other');
  });
  it('knows Starship by its rocket', () => expect(familiesOf({ provider: 'SpaceX', rocket: 'Starship' })).toContain('starship'));
  it('files Chinese providers under China', () => expect(familiesOf({ provider: 'LandSpace', providerCountry: 'CN' })).toContain('china'));
  it('falls back to Others', () => expect(familiesOf({ provider: 'Somebody New' })).toEqual(['other']));
});

const LL2 = {
  id: 'a1b2c3', name: 'Falcon 9 Block 5 | Starlink Group 15-21', net: '2026-12-20T20:45:00Z',
  net_precision: { abbrev: 'SEC', name: 'Second' }, status: { abbrev: 'Go', name: 'Go for Launch' },
  window_start: '2026-12-20T20:45:00Z', window_end: '2026-12-21T00:45:00Z',
  launch_service_provider: { name: 'SpaceX', abbrev: 'SpX', country: [{ alpha_2_code: 'US' }] },
  rocket: { configuration: { name: 'Falcon 9', full_name: 'Falcon 9 Block 5', reusable: true }, launcher_stage: [{ launcher: { serial_number: 'B1080', flights: 22 }, landing: { attempt: true, success: null, landing_location: { name: 'A Shortfall of Gravitas', abbrev: 'ASOG' } } }] },
  mission: { name: 'Starlink Group 15-21', type: 'Communications', orbit: { abbrev: 'LEO', name: 'Low Earth Orbit' }, description: 'x'.repeat(900) },
  pad: { name: 'Space Launch Complex 40', latitude: '28.56', longitude: '-80.58', location: { name: 'Cape Canaveral SFS, FL, USA', timezone_name: 'America/New_York' } },
  timeline: [{ relative_time: 'PT2M30S', type: { abbrev: 'MECO', description: 'Main engine cutoff' } }, { relative_time: '-PT38M', type: { abbrev: 'Prop', description: 'Propellant loading' } }],
};

describe('packLaunch', () => {
  const p = packLaunch(LL2);
  it('keeps the essentials the app keys on', () => {
    expect(p).toMatchObject({ id: 'a1b2c3', net: LL2.net, prec: 'SEC', status: 'Go', provider: 'SpaceX', rocket: 'Falcon 9', orbit: 'LEO', lat: 28.56, lon: -80.58, tz: 'America/New_York', providerCountry: 'US' });
  });
  it('clips long descriptions', () => expect(p.missionDesc.length).toBeLessThanOrEqual(700));
  it('sorts the timeline by time, in seconds', () => expect(p.timeline.map(e => e[0])).toEqual([-2280, 150]));
  it('keeps the booster and its landing', () => expect(p.boosters[0]).toMatchObject({ serial: 'B1080', landing: { attempt: true, whereAbbr: 'ASOG' } }));
  it('tolerates a list-mode record with most fields missing', () => {
    const q = packLaunch({ id: 'x', name: 'Mystery', net: '2027-01-01T00:00:00Z' });
    expect(q).toMatchObject({ id: 'x', desig: null, rocket: null, boosters: [], timeline: [], crew: [], families: ['other'] });
  });
  it('keeps launch_designator as desig, or null', () => {
    expect(packLaunch({ ...LL2, launch_designator: '2026-256' }).desig).toBe('2026-256');
    expect(packLaunch({ ...LL2, launch_designator: null }).desig).toBeNull();
    expect(packLaunch(LL2).desig).toBeNull();
  });
});

describe('measured orbits from sats.json', () => {
  const cols = ['norad', 'name', 'cospar', 'epoch', 'mm', 'ecc', 'inc', 'raan', 'argp', 'ma', 'bstar', 'ndot', 'nddot', 'group'];
  const row = (cospar, inc) => [60000, 'SAT', cospar, 1766150000, 15.5, 0.0001, inc, 0, 0, 0, 0, 0, 0, 9];
  const satsFile = (rows, src = 'CelesTrak GP (active)') => ({ v: 1, at: '2026-12-21T12:00:00Z', src, groups: [], cols, sats: rows });

  it('sets incMeasured to the median inclination of matching rows only, rounded to 0.1', () => {
    const recent = [
      { id: 'r1', desig: '2026-256' },
      { id: 'r2', desig: '2026-257' },
      { id: 'r3', desig: null },
    ];
    const sats = satsFile([
      row('2026-256A', 30.34),
      row('2026-256B', 30.42),
      row('2026-256AA', 30.91),
      row('2026-999A', 97.6),
      row('2026-257A', 53.14),
      row('2026-257B', 53.26),
    ]);
    attachMeasuredOrbits(recent, sats);
    expect(recent[0].incMeasured).toBe(30.4);
    expect(recent[1].incMeasured).toBe(53.2);
    expect(recent[2].incMeasured).toBeUndefined();
  });

  it('matches the whole designator so 2026-25 never matches 2026-256A', () => {
    const recent = [{ id: 'r1', desig: '2026-25' }, { id: 'r2', desig: '2026-256' }];
    const sats = satsFile([
      row('2026-256A', 30.41),
      row('2026-256B', 30.44),
      row('2026-25', 80.0),
    ]);
    attachMeasuredOrbits(recent, sats);
    expect(recent[0].incMeasured).toBeUndefined();
    expect(recent[1].incMeasured).toBe(30.4);
  });

  it('leaves launches untouched when no rows match, or sats.json is missing or sample data', () => {
    const dir = mkdtempSync(join(tmpdir(), 'apogee-meas-'));
    const outDir = pathToFileURL(dir + '/');
    try {
      const base = { id: 'r1', name: 'Starship | Flight 16', net: '2026-12-21T12:00:00Z', desig: '2026-256' };
      // Missing sats.json
      writeLaunches('2026-12-21T15:00:00Z', [], [{ ...base }], 'Launch Library 2', { v: 1, updated: '' }, { outDir });
      let out = JSON.parse(readFileSync(join(dir, 'launches.json'), 'utf8'));
      expect(out.recent[0].incMeasured).toBeUndefined();

      // Sample (fixture) sats.json
      writeFileSync(join(dir, 'sats.json'), JSON.stringify(satsFile([row('2026-256A', 30.4)], 'fixture')));
      writeLaunches('2026-12-21T15:00:00Z', [], [{ ...base }], 'Launch Library 2', { v: 1, updated: '' }, { outDir });
      out = JSON.parse(readFileSync(join(dir, 'launches.json'), 'utf8'));
      expect(out.recent[0].incMeasured).toBeUndefined();

      // Real sats.json with no matching rows
      writeFileSync(join(dir, 'sats.json'), JSON.stringify(satsFile([row('2026-250A', 51.6)])));
      writeLaunches('2026-12-21T15:00:00Z', [], [{ ...base }], 'Launch Library 2', { v: 1, updated: '' }, { outDir });
      out = JSON.parse(readFileSync(join(dir, 'launches.json'), 'utf8'));
      expect(out.recent[0].incMeasured).toBeUndefined();

      // Real sats.json with matching rows
      writeFileSync(join(dir, 'sats.json'), JSON.stringify(satsFile([row('2026-256A', 30.38), row('2026-256B', 30.42), row('2026-256C', 30.41)])));
      writeLaunches('2026-12-21T15:00:00Z', [], [{ ...base }], 'Launch Library 2', { v: 1, updated: '' }, { outDir });
      out = JSON.parse(readFileSync(join(dir, 'launches.json'), 'utf8'));
      expect(out.recent[0].incMeasured).toBe(30.4);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('launch history', () => {
  const a = { id: 'L', net: '2026-12-20T20:00:00Z', prec: 'HR', status: 'TBC' };
  it('adds an entry only when the time, precision or status changes', () => {
    let h = updateHistory({}, [a], '2026-12-18T00:00:00Z');
    h = updateHistory(h, [a], '2026-12-18T01:00:00Z');
    expect(h.L.seen).toHaveLength(1);
    h = updateHistory(h, [{ ...a, prec: 'SEC' }], '2026-12-18T02:00:00Z');
    h = updateHistory(h, [{ ...a, prec: 'SEC', net: '2026-12-20T22:00:00Z' }], '2026-12-18T03:00:00Z');
    expect(h.L.seen).toHaveLength(3);
    expect(slips(h.L)).toBe(1);   // the precision tightening is not a move
  });
  it('forgets launches unseen for 60 days', () => {
    const h = updateHistory({ old: { first: '2026-01-01T00:00:00Z', seen: [], lastSeen: '2026-01-01T00:00:00Z' } }, [], '2026-12-18T00:00:00Z');
    expect(h.old).toBeUndefined();
  });
  it('versions the history file with v and updated', () => {
    const h = updateHistory({}, [a], '2026-12-18T05:00:00Z');
    expect(h.v).toBe(HISTORY_VERSION);
    expect(h.updated).toBe('2026-12-18T05:00:00Z');
    expect(isValidHistory(h)).toBe(true);
  });
  it('cache lost or corrupt but site reachable -> history restored from site', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'apogee-hist-'));
    const outDir = pathToFileURL(dir + '/');
    try {
      const siteCopy = {
        v: 1,
        updated: '2026-12-20T12:00:00Z',
        L: { first: '2026-12-20T20:00:00Z', seen: [['2026-12-19T10:00:00Z', '2026-12-20T20:00:00Z', 'MIN', 'Go'], ['2026-12-20T12:00:00Z', '2026-12-21T20:00:00Z', 'MIN', 'TBC']], lastSeen: '2026-12-20T12:00:00Z', seq: 1 },
      };
      // Missing cache -> restored from site
      const restored = await restoreHistory({ outDir, fetchJSON: async () => siteCopy });
      expect(restored.v).toBe(1);
      expect(restored.updated).toBe('2026-12-20T12:00:00Z');
      expect(restored.L.seen).toHaveLength(2);
      expect(restored.L.seq).toBe(1);
      const onDisk = JSON.parse(readFileSync(join(dir, 'launch-history.json'), 'utf8'));
      expect(onDisk.L.seen).toHaveLength(2);

      // Corrupt cache -> restored from site
      writeFileSync(join(dir, 'launch-history.json'), '{not-valid-json');
      const fromCorrupt = await restoreHistory({ outDir, fetchJSON: async () => siteCopy });
      expect(fromCorrupt.L.seen).toHaveLength(2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('older or empty history never overwrites newer history', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'apogee-hist-'));
    const outDir = pathToFileURL(dir + '/');
    try {
      const newer = {
        v: 1,
        updated: '2026-12-20T15:00:00Z',
        L: { first: '2026-12-20T20:00:00Z', seen: [['2026-12-19T10:00:00Z', '2026-12-20T20:00:00Z', 'MIN', 'Go'], ['2026-12-20T15:00:00Z', '2026-12-21T20:00:00Z', 'MIN', 'TBC']], lastSeen: '2026-12-20T15:00:00Z', seq: 2 },
      };
      const older = {
        v: 1,
        updated: '2026-12-20T10:00:00Z',
        L: { first: '2026-12-20T20:00:00Z', seen: [['2026-12-19T10:00:00Z', '2026-12-20T20:00:00Z', 'MIN', 'Go']], lastSeen: '2026-12-20T10:00:00Z', seq: 0 },
      };
      saveHistory(newer, { outDir });

      // Older site copy during restoreHistory keeps newer local copy
      const kept = await restoreHistory({ outDir, fetchJSON: async () => older });
      expect(kept.updated).toBe('2026-12-20T15:00:00Z');
      expect(kept.L.seq).toBe(2);

      // Direct saveHistory with older or empty history refuses to overwrite newer
      saveHistory(older, { outDir });
      saveHistory({ v: 1, updated: '2026-12-20T16:00:00Z' }, { outDir });
      const onDisk = JSON.parse(readFileSync(join(dir, 'launch-history.json'), 'utf8'));
      expect(onDisk.updated).toBe('2026-12-20T15:00:00Z');
      expect(onDisk.L.seq).toBe(2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('buildFeedPool deduplicates overlapping recent/launches and keeps scrubs to March', () => {
    const now = Date.parse('2026-12-20T21:20:00Z');
    const lDupUp = { id: 'dup', name: 'F9 | M', mission: 'M', rocket: 'Falcon 9', net: '2026-12-20T20:00:00Z', prec: 'MIN', status: 'Go' };
    const lDupDone = { ...lDupUp, status: 'Success' };
    const lMarch = { id: 'sc1', name: 'Starship | Flight 16', mission: 'Flight 16', rocket: 'Starship', net: '2027-03-01T00:00:00Z', prec: 'M', status: 'TBD' };
    const hist = {
      v: 1,
      updated: '2026-12-20T21:07:00Z',
      sc1: { first: '2026-12-20T21:00:00Z', seen: [['2026-12-20T20:47:00Z', '2026-12-20T21:00:00Z', 'MIN', 'Go'], ['2026-12-20T21:07:00Z', '2027-03-01T00:00:00Z', 'M', 'TBD']] },
    };
    const pool = buildFeedPool({ recent: [lDupDone], launches: [lDupUp, lMarch] }, hist, now);
    expect(pool.filter(x => x.id === 'dup')).toHaveLength(1);
    expect(pool.find(x => x.id === 'dup').status).toBe('Success');
    expect(pool.find(x => x.id === 'sc1')).toBeDefined();
  });
});

describe('Findings 2, 38 & 39: restore semantics, overlap dedupe, and history validation', () => {
  const httpErr = (status, msg = '') => Object.assign(new Error(`${status} ${msg}`.trim()), { status });

  it('Finding 2: a 404 starts fresh for both launch-history and archive', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'apogee-404-'));
    const outDir = pathToFileURL(dir + '/');
    try {
      let histCalls = 0;
      const freshHist = await restoreHistory({
        outDir,
        retryDelayMs: 0,
        fetchJSON: async () => { histCalls++; throw httpErr(404, 'Not Found'); },
      });
      expect(histCalls).toBe(1);
      expect(freshHist).toEqual({ v: HISTORY_VERSION, updated: '' });

      let idxCalls = 0;
      await archive([], false, {
        outDir,
        retryDelayMs: 0,
        fetchJSON: async url => {
          if (url.endsWith('index.json')) { idxCalls++; throw httpErr(404, 'Not Found'); }
          return { count: 0, results: [] };
        },
      });
      expect(idxCalls).toBe(1);
      const idx = JSON.parse(readFileSync(join(dir, 'archive/index.json'), 'utf8'));
      expect(idx.cos).toEqual({});
      expect(idx.done).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('Finding 2: a 503 retries twice, fails the run, and writes nothing (history, archive index, and company files)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'apogee-503-'));
    const outDir = pathToFileURL(dir + '/');
    try {
      // 1. launch-history.json 503 -> 3 attempts (1 + 2 retries), throws, writes nothing
      let histCalls = 0;
      await expect(restoreHistory({
        outDir,
        retryDelayMs: 0,
        fetchJSON: async () => { histCalls++; throw httpErr(503, 'Service Unavailable'); },
      })).rejects.toThrow(/503/);
      expect(histCalls).toBe(3);
      expect(existsSync(join(dir, 'launch-history.json'))).toBe(false);

      // 2. archive/index.json 503 -> 3 attempts, throws, writes nothing
      let idxCalls = 0;
      await expect(archive([], false, {
        outDir,
        retryDelayMs: 0,
        fetchJSON: async () => { idxCalls++; throw httpErr(503, 'Service Unavailable'); },
      })).rejects.toThrow(/503/);
      expect(idxCalls).toBe(3);
      expect(existsSync(join(dir, 'archive'))).toBe(false);

      // 3. archive company file listed in index returns 503 -> retries twice, throws, writes nothing
      let spxCalls = 0, rlCalls = 0;
      await expect(archive([], false, {
        outDir,
        retryDelayMs: 0,
        fetchJSON: async url => {
          if (url.endsWith('index.json')) return { v: 1, cursor: '2020-01-01T00:00:00Z', done: true, pageAt: null, cos: { spacex: { n: 1 }, rocketlab: { n: 1 } } };
          if (url.endsWith('spacex.json')) { spxCalls++; return { v: 1, co: 'spacex', tl: [], L: [] }; }
          if (url.endsWith('rocketlab.json')) { rlCalls++; throw httpErr(503, 'Service Unavailable'); }
          throw new Error('unexpected url ' + url);
        },
      })).rejects.toThrow(/503/);
      expect(spxCalls).toBe(1);
      expect(rlCalls).toBe(3);
      expect(existsSync(join(dir, 'archive'))).toBe(false);

      // 4. archive company file listed in index returns 404 -> fails the run and writes nothing
      await expect(archive([], false, {
        outDir,
        retryDelayMs: 0,
        fetchJSON: async url => {
          if (url.endsWith('index.json')) return { v: 1, cursor: '2020-01-01T00:00:00Z', done: true, pageAt: null, cos: { spacex: { n: 1 } } };
          if (url.endsWith('spacex.json')) throw httpErr(404, 'Not Found');
          throw new Error('unexpected url ' + url);
        },
      })).rejects.toThrow(/404/);
      expect(existsSync(join(dir, 'archive'))).toBe(false);

      // 5. transient 503 that succeeds on retry restores and writes all indexed company files to disk
      let rlTry = 0;
      await archive([], false, {
        outDir,
        retryDelayMs: 0,
        fetchJSON: async url => {
          if (url.endsWith('index.json')) return { v: 1, cursor: '2020-01-01T00:00:00Z', done: true, pageAt: null, cos: { spacex: { n: 1 }, rocketlab: { n: 1 } } };
          if (url.endsWith('spacex.json')) return { v: 1, co: 'spacex', tl: [], L: [] };
          if (url.endsWith('rocketlab.json')) {
            rlTry++;
            if (rlTry < 3) throw httpErr(503, 'Transient');
            return { v: 1, co: 'rocketlab', tl: [], L: [] };
          }
          throw new Error('unexpected url ' + url);
        },
      });
      expect(rlTry).toBe(3);
      expect(existsSync(join(dir, 'archive/index.json'))).toBe(true);
      expect(existsSync(join(dir, 'archive/spacex.json'))).toBe(true);
      expect(existsSync(join(dir, 'archive/rocketlab.json'))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('Finding 38: deduplicates overlapping upcoming/recent launches before updateHistory so SEQUENCE stops growing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'apogee-dedupe-'));
    const outDir = pathToFileURL(dir + '/');
    try {
      const net = '2026-12-20T20:00:00Z';
      const asGo = { id: 'overlap-1', name: 'Falcon 9 | Test', net, prec: 'MIN', status: 'Go', updated: '2026-12-20T19:00:00Z' };
      const asSuccess = { id: 'overlap-1', name: 'Falcon 9 | Test', net, prec: 'MIN', status: 'Success', updated: '2026-12-20T20:15:00Z' };

      // Run 0: before liftoff (only in upcoming as Go)
      writeLaunches('2026-12-20T19:00:00Z', [asGo], [], 'Launch Library 2', null, { outDir });
      let hist = JSON.parse(readFileSync(join(dir, 'launch-history.json'), 'utf8'));
      expect(hist['overlap-1'].seen).toHaveLength(1);
      expect(hist['overlap-1'].seq).toBe(0);

      // Run 1: in both upcoming (still Go) and recent (Success) -> single Go -> Success transition, seq = 1
      writeLaunches('2026-12-20T20:20:00Z', [asGo], [asSuccess], 'Launch Library 2', null, { outDir });
      hist = JSON.parse(readFileSync(join(dir, 'launch-history.json'), 'utf8'));
      expect(hist['overlap-1'].seen.map(r => r[3])).toEqual(['Go', 'Success']);
      expect(hist['overlap-1'].seq).toBe(1);

      // Run 2 & 3: still overlapping in both lists -> no extra Go/Success rows, SEQUENCE stays 1
      writeLaunches('2026-12-20T20:40:00Z', [asGo], [asSuccess], 'Launch Library 2', null, { outDir });
      writeLaunches('2026-12-20T21:00:00Z', [asGo], [asSuccess], 'Launch Library 2', null, { outDir });
      hist = JSON.parse(readFileSync(join(dir, 'launch-history.json'), 'utf8'));
      expect(hist['overlap-1'].seen.map(r => r[3])).toEqual(['Go', 'Success']);
      expect(hist['overlap-1'].seq).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('Finding 39: drops null/malformed history rows and bad entries with a warning and normalizes invalid seq', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect(isValidHistoryRow(null)).toBe(false);
      expect(isValidHistoryRow(['2026-12-20T10:00:00Z', '2026-12-20T20:00:00Z', 'MIN'])).toBe(false);
      expect(isValidHistoryRow(['2026-02-30T10:00:00Z', '2026-12-20T20:00:00Z', 'MIN', 'Go'])).toBe(false);
      expect(isValidHistoryRow(['2026-12-20', '2026-12-20T20:00:00Z', 'MIN', 'Go'])).toBe(false);
      expect(isValidHistoryRow(['2026-12-20T10:00:00Z', '2026-12-20T20:00:00Z', 'MIN', 'Go'])).toBe(true);

      const corrupt = {
        v: 1,
        updated: '2026-12-20T12:00:00Z',
        good: {
          first: '2026-12-20T20:00:00Z',
          seen: [
            null,
            ['2026-12-19T10:00:00Z', '2026-12-20T20:00:00Z', 'MIN', 'Go'],
            ['2026-02-30T10:00:00Z', '2026-12-20T20:00:00Z', 'MIN', 'Go'],
            ['only-two', '2026-12-20T20:00:00Z'],
            ['2026-12-20T12:00:00Z', '2026-12-21T20:00:00Z', 'MIN', 'TBC'],
          ],
          lastSeen: '2026-12-20T12:00:00Z',
          seq: 2.5,
        },
        broken: 'not-an-entry',
      };

      const cleaned = sanitizeHistory(corrupt);
      expect(cleaned.broken).toBeUndefined();
      expect(cleaned.good.seen).toHaveLength(2);
      expect(cleaned.good.seen.map(r => r[3])).toEqual(['Go', 'TBC']);
      expect(cleaned.good.seq).toBe(1);
      expect(seqOf({ seen: corrupt.good.seen, seq: -3 })).toBe(1);
      expect(warn).toHaveBeenCalled();

      // updateHistory and mergeHistory do not throw on null rows and preserve valid rows
      const updated = updateHistory(corrupt, [{ id: 'good', net: '2026-12-21T20:00:00Z', prec: 'MIN', status: 'TBC' }], '2026-12-20T13:00:00Z');
      expect(updated.good.seen).toHaveLength(2);
      expect(updated.good.seq).toBe(1);
      expect(updated.broken).toBeUndefined();

      const merged = mergeHistory(corrupt, { v: 1, updated: '2026-12-20T12:00:00Z' });
      expect(merged.good.seen).toHaveLength(2);
    } finally {
      warn.mockRestore();
    }
  });

  it('Finding 39: refuses to rewrite or downgrade a future history version (v 999)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'apogee-v999-'));
    const outDir = pathToFileURL(dir + '/');
    try {
      const future = {
        v: 999,
        updated: '2026-12-20T12:00:00Z',
        L: { first: '2026-12-20T20:00:00Z', seen: [['2026-12-20T12:00:00Z', '2026-12-20T20:00:00Z', 'MIN', 'Go']], lastSeen: '2026-12-20T12:00:00Z', seq: 0 },
      };

      expect(isValidHistory(future)).toBe(false);
      expect(() => sanitizeHistory(future)).toThrow(/999/);
      expect(() => updateHistory(future, [], '2026-12-20T13:00:00Z')).toThrow(/999/);
      expect(() => mergeHistory(future, {})).toThrow(/999/);
      expect(() => mergeHistory({}, future)).toThrow(/999/);

      // Remote v 999 during restoreHistory -> throws and writes nothing
      await expect(restoreHistory({ outDir, retryDelayMs: 0, fetchJSON: async () => future })).rejects.toThrow(/999/);
      expect(existsSync(join(dir, 'launch-history.json'))).toBe(false);

      // Local v 999 on disk -> restoreHistory, saveHistory, and writeLaunches refuse and keep disk untouched
      const raw = JSON.stringify(future);
      writeFileSync(join(dir, 'launch-history.json'), raw);
      await expect(restoreHistory({ outDir, retryDelayMs: 0, fetchJSON: async () => { throw httpErr(404); } })).rejects.toThrow(/999/);
      expect(() => saveHistory({ v: 1, updated: '2026-12-20T14:00:00Z' }, { outDir })).toThrow(/999/);
      expect(() => writeLaunches('2026-12-20T14:00:00Z', [], [], 'Launch Library 2', null, { outDir })).toThrow(/999/);
      expect(readFileSync(join(dir, 'launch-history.json'), 'utf8')).toBe(raw);
      expect(existsSync(join(dir, 'launches.json'))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('writeSatCounts (data/sat-counts.json)', () => {
  it('writes group counts from sats.json on disk without any network request and sums to the satellite count', () => {
    const dir = mkdtempSync(join(tmpdir(), 'apogee-sat-counts-'));
    const outDir = pathToFileURL(dir + '/');
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    try {
      const cols = ['norad', 'name', 'cospar', 'epoch', 'mm', 'ecc', 'inc', 'raan', 'argp', 'ma', 'bstar', 'ndot', 'nddot', 'group'];
      const row = (id, g) => [id, `SAT-${id}`, '2026-001A', 1766150000, 15.0, 0.0001, 53, 0, 0, 0, 0, 0, 0, g];
      const satsFile = {
        v: 1,
        at: '2026-12-24T08:00:00Z',
        src: 'CelesTrak GP (active)',
        groups: ['stations', 'starlink', 'oneweb', 'kuiper', 'other'],
        cols,
        sats: [row(1, 0), row(2, 1), row(3, 1), row(4, 1), row(5, 2), row(6, 3), row(7, 3), row(8, 4)],
      };
      writeFileSync(join(dir, 'sats.json'), JSON.stringify(satsFile));

      const res = writeSatCounts({ outDir });
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(res).toEqual({
        v: 1,
        at: '2026-12-24T08:00:00Z',
        src: 'CelesTrak GP (active)',
        counts: { stations: 1, starlink: 3, oneweb: 1, kuiper: 2, other: 1 },
      });
      const onDisk = JSON.parse(readFileSync(join(dir, 'sat-counts.json'), 'utf8'));
      expect(onDisk).toEqual(res);
      const total = Object.values(onDisk.counts).reduce((a, b) => a + b, 0);
      expect(total).toBe(satsFile.sats.length);

      // Omits src when sats.json has none
      const noSrcDir = mkdtempSync(join(tmpdir(), 'apogee-sat-counts-nosrc-'));
      try {
        const { src: _s, ...withoutSrc } = satsFile;
        writeFileSync(join(noSrcDir, 'sats.json'), JSON.stringify(withoutSrc));
        const res2 = writeSatCounts({ outDir: pathToFileURL(noSrcDir + '/') });
        expect(res2).not.toBeNull();
        expect('src' in res2).toBe(false);
        expect(Object.values(res2.counts).reduce((a, b) => a + b, 0)).toBe(satsFile.sats.length);
      } finally {
        rmSync(noSrcDir, { recursive: true, force: true });
      }
    } finally {
      fetchSpy.mockRestore();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('writes nothing and does not throw when sats.json is missing or invalid', () => {
    const dir = mkdtempSync(join(tmpdir(), 'apogee-sat-counts-bad-'));
    const outDir = pathToFileURL(dir + '/');
    try {
      // Missing sats.json
      expect(writeSatCounts({ outDir })).toBeNull();
      expect(existsSync(join(dir, 'sat-counts.json'))).toBe(false);

      // Corrupt JSON
      writeFileSync(join(dir, 'sats.json'), '{not json');
      expect(writeSatCounts({ outDir })).toBeNull();
      expect(existsSync(join(dir, 'sat-counts.json'))).toBe(false);

      // Invalid group index
      writeFileSync(join(dir, 'sats.json'), JSON.stringify({
        v: 1, at: '2026-12-24T08:00:00Z', groups: ['stations'], sats: [[1, 'X', '', 0, 15, 0, 50, 0, 0, 0, 0, 0, 0, 9]],
      }));
      expect(writeSatCounts({ outDir })).toBeNull();
      expect(existsSync(join(dir, 'sat-counts.json'))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
