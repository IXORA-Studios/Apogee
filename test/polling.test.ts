// @vitest-environment happy-dom
// Direct Launch Library 2 polling near T-0: bounded candidates, checkpoint schedule, rolling-hour budget,
// backoff instead of permanent disable, and validLaunch guarding on fresh records.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const MIN = 60e3;
const HR = 3600e3;
const T0 = Date.parse('2026-12-21T18:00:00Z');

const makeLaunch = (id: string, netMs: number, status = 'Go') => ({
  id,
  name: `Rocket | ${id}`,
  net: new Date(netMs).toISOString(),
  prec: 'MIN',
  status,
  statusName: status,
  rocket: 'Falcon 9',
  mission: id,
  site: 'Cape Canaveral',
  tz: 'America/New_York',
  lat: 28.5,
  lon: -80.6,
  live: false,
});

const rawLL2 = (id: string, netMs: number, status = 'Go', extra: Record<string, any> = {}) => ({
  id,
  name: `Rocket | ${id}`,
  net: new Date(netMs).toISOString(),
  net_precision: { abbrev: 'MIN', name: 'Minute' },
  status: { abbrev: status, name: status },
  rocket: { configuration: { name: 'Falcon 9' } },
  mission: { name: id },
  pad: { name: 'SLC-40', location: { name: 'Cape Canaveral', timezone_name: 'America/New_York' } },
  ...extra,
});

async function setup(launches: any[], nowMs: number, ll2Handler: (id: string, url: string) => Promise<any> | any) {
  vi.resetModules();
  localStorage.clear();
  vi.useFakeTimers();
  vi.setSystemTime(nowMs);
  const calls: { at: number; url: string }[] = [];

  (globalThis as any).fetch = vi.fn(async (url: string) => {
    if (url.startsWith('https://ll.thespacedevs.com/')) {
      calls.push({ at: Date.now(), url });
      const id = url.match(/\/launches\/([^/]+)\//)?.[1] || '';
      return await ll2Handler(id, url);
    }
    if (/history/.test(url)) return { ok: true, status: 200, json: async () => ({}) };
    if (/cal\//.test(url)) return { ok: true, status: 200, json: async () => ({ feeds: [] }) };
    return {
      ok: true,
      status: 200,
      json: async () => ({ at: '2026-12-21T15:00:00Z', source: 'll2', launches, recent: [] }),
    };
  });

  const mod = await import('../src/sky/launches');
  await mod.loadLaunches();
  // let the fire-and-forget initial nearT0() settle at nowMs
  for (let i = 0; i < 6; i++) await Promise.resolve();
  return { mod, calls };
}

describe('nearT0 candidate selection and bounds', () => {
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('prefers an imminent launch in 10 min over a stale Hold (even when the Hold is watched)', async () => {
    const staleHold = makeLaunch('hold-old', T0 - 24 * HR, 'Hold');   // > 6 h old: dropped
    const recentHold = makeLaunch('hold-3h', T0 - 3 * HR, 'Hold');    // within 6 h, watched, but 3 h away
    const imminent = makeLaunch('soon-10m', T0 + 10 * MIN, 'Go');     // 10 min away, unwatched
    const { mod, calls } = await setup([staleHold, recentHold, imminent], T0, id => ({
      ok: true, status: 200, json: async () => rawLL2(id, T0 + 10 * MIN, 'Go'),
    }));

    // Even if both Holds are watched, the 10-minute launch wins by imminence
    expect(mod.selectCandidate([staleHold, recentHold, imminent], T0, ['hold-old', 'hold-3h'])?.id).toBe('soon-10m');
    // Stale Hold alone (> 6 h past T-0) is excluded completely
    expect(mod.selectCandidate([staleHold], T0, ['hold-old'])).toBeNull();
    // Watch list breaks ties when two launches have equal imminence
    const tieA = makeLaunch('tie-a', T0 + 10 * MIN, 'Go');
    const tieB = makeLaunch('tie-b', T0 + 10 * MIN, 'Go');
    expect(mod.selectCandidate([tieA, tieB], T0, ['tie-b'])?.id).toBe('tie-b');
    // Direct poll picked the imminent launch
    expect(calls.length).toBe(1);
    expect(calls[0].url).toContain('/launches/soon-10m/');
  });

  it('drops an In Flight launch once it is 3 h past T-0', async () => {
    const stuck = makeLaunch('stuck-flight', T0 - 3 * HR, 'In Flight');
    const active = makeLaunch('active-flight', T0 - 1 * HR, 'In Flight');
    const { mod, calls } = await setup([stuck], T0, id => ({
      ok: true, status: 200, json: async () => rawLL2(id, T0 - 3 * HR, 'In Flight'),
    }));

    expect(mod.selectCandidate([stuck], T0)).toBeNull();
    expect(mod.selectCandidate([active], T0)?.id).toBe('active-flight');
    expect(calls).toHaveLength(0);
  });
});

describe('nearT0 checkpoint cadence, rolling-hour budget, and late wake', () => {
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('fires each checkpoint once and never exceeds 8 calls in any rolling hour across T-2h to T+20m', async () => {
    const l = makeLaunch('f9-next', T0, 'Go');
    // Start at T-2h (before T-90m checkpoint)
    const { mod, calls } = await setup([l], T0 - 120 * MIN, id => ({
      ok: true, status: 200, json: async () => rawLL2(id, T0, 'Go'),
    }));
    expect(calls).toHaveLength(0);

    // Step minute by minute from T-120m to T+20m calling nearT0()
    for (let m = -119; m <= 20; m++) {
      vi.setSystemTime(T0 + m * MIN);
      await mod.nearT0(false);
    }

    const firedMins = calls.map(c => Math.round((c.at - T0) / MIN));
    expect(firedMins).toEqual([-90, -45, -20, -10, -3, 1, 5, 15]);

    // Sliding 60-minute window never exceeds 8 calls
    for (const c of calls) {
      const inHour = calls.filter(x => x.at >= c.at && x.at < c.at + HR).length;
      expect(inHour).toBeLessThanOrEqual(8);
    }
  });

  it('a tab that wakes up late makes only the latest missed checkpoint, not all of them', async () => {
    const l = makeLaunch('f9-late', T0, 'Go');
    // Wake up at T-5m (missed T-90m, T-45m, T-20m, T-10m)
    const { mod, calls } = await setup([l], T0 - 5 * MIN, id => ({
      ok: true, status: 200, json: async () => rawLL2(id, T0, 'Go'),
    }));
    expect(calls).toHaveLength(1);

    // Another tick at T-4m does NOT replay earlier missed checkpoints
    vi.setSystemTime(T0 - 4 * MIN);
    await mod.nearT0(false);
    expect(calls).toHaveLength(1);

    // Next real checkpoint at T-3m fires once
    vi.setSystemTime(T0 - 3 * MIN);
    await mod.nearT0(false);
    expect(calls).toHaveLength(2);
  });

  it('polls every 10 min while on Hold and respects the 8 calls/hour budget and visibility wakeup', async () => {
    const l = makeLaunch('hold-live', T0, 'Hold');
    const { mod, calls } = await setup([l], T0, id => ({
      ok: true, status: 200, json: async () => rawLL2(id, T0, 'Hold'),
    }));
    expect(calls).toHaveLength(1);

    // At +5 min: still within 10-min Hold gap -> no call on timer
    vi.setSystemTime(T0 + 5 * MIN);
    await mod.nearT0(false);
    expect(calls).toHaveLength(1);

    // At +10 min: 10-min Hold gap elapsed -> calls once
    vi.setSystemTime(T0 + 10 * MIN);
    await mod.nearT0(false);
    expect(calls).toHaveLength(2);

    // Returning to visible at +13 min (> 2 min since +10 min) triggers one call
    vi.setSystemTime(T0 + 13 * MIN);
    await mod.nearT0(true);
    expect(calls).toHaveLength(3);

    // Rapid visibility bounce within 2 min (+14 min) does not call again
    vi.setSystemTime(T0 + 14 * MIN);
    await mod.nearT0(true);
    expect(calls).toHaveLength(3);

    // Repeated visibility/Hold checks stop once the 8/hour rolling budget is spent
    for (let k = 1; k <= 10; k++) {
      vi.setSystemTime(T0 + 14 * MIN + k * 4 * MIN);
      await mod.nearT0(true);
    }
    expect(calls).toHaveLength(8);
  });
});

describe('nearT0 backoff, CORS-only disable, and validLaunch guard', () => {
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('backs off (5, 10, 20, 30 min) after failures/429s instead of permanently disabling, and only writes apogee.ll2 on success', async () => {
    const l = makeLaunch('f9-retry', T0, 'Hold');
    let mode: 'throw' | '429' | 'ok' = 'throw';
    const { mod, calls } = await setup([l], T0, id => {
      if (mode === 'throw') throw new Error('transient network error');
      if (mode === '429') return { ok: false, status: 429, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => rawLL2(id, T0, 'Hold') };
    });

    // Initial failure at T0 -> 5 min backoff, shared timestamp NOT written
    expect(calls).toHaveLength(1);
    expect(localStorage.getItem('apogee.ll2')).toBeNull();

    // Still backed off at +4 min
    vi.setSystemTime(T0 + 4 * MIN);
    await mod.nearT0(true);
    expect(calls).toHaveLength(1);

    // At +5 min: retries (now 429) -> 10 min backoff
    mode = '429';
    vi.setSystemTime(T0 + 5 * MIN);
    await mod.nearT0(false);
    expect(calls).toHaveLength(2);
    expect(localStorage.getItem('apogee.ll2')).toBeNull();

    // Still backed off at +14 min
    vi.setSystemTime(T0 + 14 * MIN);
    await mod.nearT0(true);
    expect(calls).toHaveLength(2);

    // At +15 min (5 + 10): retries and succeeds -> writes apogee.ll2 and resets backoff
    mode = 'ok';
    vi.setSystemTime(T0 + 15 * MIN);
    await mod.nearT0(false);
    expect(calls).toHaveLength(3);
    expect(Number(localStorage.getItem('apogee.ll2'))).toBe(T0 + 15 * MIN);
  });

  it('disables direct polling only after two CORS-type TypeErrors in a row', async () => {
    const l = makeLaunch('f9-cors', T0, 'Hold');
    const { mod, calls } = await setup([l], T0, () => { throw new TypeError('Failed to fetch'); });
    expect(calls).toHaveLength(1);

    // First TypeError backs off 5 min (not disabled yet)
    vi.setSystemTime(T0 + 5 * MIN);
    await mod.nearT0(false);
    expect(calls).toHaveLength(2);

    // Second consecutive TypeError disables direct polling for the session
    vi.setSystemTime(T0 + 60 * MIN);
    await mod.nearT0(true);
    expect(calls).toHaveLength(2);
  });

  it('ignores an invalid fresh record and keeps the old launch record intact', async () => {
    const l = makeLaunch('f9-bad', T0, 'Go');
    const { mod, calls } = await setup([l], T0 - 10 * MIN, () => ({
      ok: true,
      status: 200,
      json: async () => ({ detail: 'Unexpected upstream error payload' }),
    }));
    expect(calls).toHaveLength(1);

    const kept = mod.launchById('f9-bad');
    expect(kept).not.toBeNull();
    expect(kept!.name).toBe('Rocket | f9-bad');
    expect(kept!.net).toBe(new Date(T0).toISOString());
    expect(mod.liveCheckedAt('f9-bad')).toBe(0);
    expect(localStorage.getItem('apogee.ll2')).toBeNull();
  });

  it('does not let a closer launch with all checkpoints done starve a second launch 45 min later', async () => {
    // Launch B lifted off 20 min ago (all checkpoints up to T+15m already done);
    // Launch A is 45 min later (at T-25m now, so its T-45m checkpoint is due).
    const launchB = makeLaunch('launch-B', T0 - 20 * MIN, 'In Flight');
    const launchA = makeLaunch('launch-A', T0 + 25 * MIN, 'Go');
    const { mod, calls } = await setup([launchB, launchA], T0 - 120 * MIN, id => ({
      ok: true,
      status: 200,
      json: async () => rawLL2(id, id === 'launch-B' ? T0 - 20 * MIN : T0 + 25 * MIN, id === 'launch-B' ? 'In Flight' : 'Go'),
    }));
    // Mark all checkpoints up to +15m already completed for launch B
    localStorage.setItem('apogee.ll2.cp', JSON.stringify({ [`launch-B@${launchB.net}`]: 15 }));
    calls.length = 0;

    // At T0: B is 20 min away (closer), A is 25 min away; B has nothing due, so A's T-45m check must run
    vi.setSystemTime(T0);
    await mod.nearT0(false);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain('/launches/launch-A/');

    // Next tick: neither B nor A has another checkpoint due -> makes no call
    vi.setSystemTime(T0 + 1 * MIN);
    await mod.nearT0(false);
    expect(calls).toHaveLength(1);
  });

  it('claims the checkpoint in localStorage before fetch (blocking a second tab) and rolls it back on failure', async () => {
    const l = makeLaunch('f9-claim', T0, 'Go');
    const cpKey = `f9-claim@${l.net}`;
    let rejectFetch!: (e: Error) => void;
    let claimedDuringFetch: number | undefined;
    let shouldFail = true;

    const { mod, calls } = await setup([l], T0 - 120 * MIN, id => {
      // Inspect localStorage while fetch is in flight (before resolving!)
      claimedDuringFetch = JSON.parse(localStorage.getItem('apogee.ll2.cp') || '{}')[cpKey];
      if (shouldFail) {
        return new Promise((_res, rej) => { rejectFetch = rej; });
      }
      return { ok: true, status: 200, json: async () => rawLL2(id, T0, 'Go') };
    });
    expect(calls).toHaveLength(0);

    // At T-10m: start first tab's fetch; checkpoint must already be claimed in localStorage
    vi.setSystemTime(T0 - 10 * MIN);
    const p1 = mod.nearT0(false);
    expect(calls).toHaveLength(1);
    expect(claimedDuringFetch).toBe(-10);

    // Simulate a second open tab reading the same localStorage while tab 1's fetch is in flight
    vi.resetModules();
    const tab2 = await import('../src/sky/launches');
    await tab2.loadLaunches();
    for (let i = 0; i < 6; i++) await Promise.resolve();
    // Tab 2 must NOT have fired a duplicate call for T-10m
    expect(calls).toHaveLength(1);

    // Now fail tab 1's fetch -> checkpoint claim must roll back
    rejectFetch(new Error('network blip'));
    await p1;
    expect(JSON.parse(localStorage.getItem('apogee.ll2.cp') || '{}')[cpKey]).toBeUndefined();

    // After 5 min backoff (at T-5m), the T-10m checkpoint can succeed cleanly
    shouldFail = false;
    vi.setSystemTime(T0 - 5 * MIN);
    await mod.nearT0(false);
    expect(calls).toHaveLength(2);
    expect(JSON.parse(localStorage.getItem('apogee.ll2.cp') || '{}')[cpKey]).toBe(-10);
  });
});
