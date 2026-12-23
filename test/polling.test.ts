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

let cleanups: Array<() => void> = [];

function trackListeners() {
  const origDocAdd = document.addEventListener.bind(document);
  const origWinAdd = window.addEventListener.bind(window);
  const docSpy = vi.spyOn(document, 'addEventListener').mockImplementation((type: any, fn: any, opts?: any) => {
    cleanups.push(() => document.removeEventListener(type, fn, opts));
    return origDocAdd(type, fn, opts);
  });
  const winSpy = vi.spyOn(window, 'addEventListener').mockImplementation((type: any, fn: any, opts?: any) => {
    cleanups.push(() => window.removeEventListener(type, fn, opts));
    return origWinAdd(type, fn, opts);
  });
  cleanups.push(() => { docSpy.mockRestore(); winSpy.mockRestore(); });
}

function cleanupAll() {
  for (const fn of cleanups.splice(0).reverse()) fn();
}

async function setup(
  launches: any[],
  nowMs: number,
  ll2Handler: (id: string, url: string, init?: RequestInit) => Promise<any> | any,
  fileHandler?: (url: string, init?: RequestInit) => Promise<any> | any,
) {
  cleanupAll();
  vi.resetModules();
  localStorage.clear();
  vi.useFakeTimers();
  vi.setSystemTime(nowMs);
  trackListeners();
  const calls: { at: number; url: string; init?: RequestInit }[] = [];

  (globalThis as any).fetch = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith('https://ll.thespacedevs.com/')) {
      calls.push({ at: Date.now(), url, init });
      const id = url.match(/\/launches\/([^/]+)\//)?.[1] || '';
      return await ll2Handler(id, url, init);
    }
    if (fileHandler) {
      const custom = await fileHandler(url, init);
      if (custom !== undefined) return custom;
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
  afterEach(() => { cleanupAll(); vi.useRealTimers(); vi.restoreAllMocks(); });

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
  afterEach(() => { cleanupAll(); vi.useRealTimers(); vi.restoreAllMocks(); });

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

    // Repeated visibility/Hold checks stop at 5 of the 8/hour budget so 3 slots remain for T-0 checkpoints
    for (let k = 1; k <= 10; k++) {
      vi.setSystemTime(T0 + 14 * MIN + k * 4 * MIN);
      await mod.nearT0(true);
    }
    expect(calls).toHaveLength(5);
  });
});

describe('nearT0 backoff, CORS-only disable, and validLaunch guard', () => {
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { cleanupAll(); vi.useRealTimers(); vi.restoreAllMocks(); });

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

describe('review #63 polling fixes (findings 5, 9, 13, 15)', () => {
  const origOnLine = Object.getOwnPropertyDescriptor(navigator, 'onLine');
  const setOnline = (val: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, value: val });

  beforeEach(() => { localStorage.clear(); setOnline(true); });
  afterEach(() => {
    cleanupAll();
    if (origOnLine) Object.defineProperty(navigator, 'onLine', origOnLine);
    else setOnline(true);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('Finding 5: an older file does not undo a fresher poll, while a newer file, newer updated, or recent record replaces it', async () => {
    const initial = { ...makeLaunch('f9-scrub', T0, 'Go'), updated: '2026-12-21T15:55:00Z' };
    let filePayload: any = { at: '2026-12-21T16:00:00Z', source: 'll2', launches: [initial], recent: [] };

    const { mod } = await setup(
      [initial],
      T0 - 90 * MIN, // 16:30:00Z — triggers T-90m direct poll
      id => ({
        ok: true,
        status: 200,
        json: async () => rawLL2(id, T0 + 2 * HR, 'TBC', { last_updated: '2026-12-21T16:28:00Z' }),
      }),
      url => (url === 'data/launches.json' ? { ok: true, status: 200, json: async () => filePayload } : undefined),
    );

    // Direct poll at 16:30 learned the launch slipped to 20:00 TBC
    expect(mod.launchById('f9-scrub')?.net).toBe(new Date(T0 + 2 * HR).toISOString());
    expect(mod.launchById('f9-scrub')?.status).toBe('TBC');

    // 1. Older deploy file (at 16:20 > 16:00, but < 16:30 poll) still has pre-scrub 18:00 Go -> polled record stays
    filePayload = {
      at: '2026-12-21T16:20:00Z',
      source: 'll2',
      launches: [{ ...makeLaunch('f9-scrub', T0, 'Go'), updated: '2026-12-21T15:55:00Z' }],
      recent: [],
    };
    await mod.reload();
    expect(mod.launchById('f9-scrub')?.net).toBe(new Date(T0 + 2 * HR).toISOString());
    expect(mod.launchById('f9-scrub')?.status).toBe('TBC');

    // 2. File whose `at` is still older (16:25 < 16:30), but whose own `updated` for this launch is newer (16:32 > 16:28) -> replaces it
    filePayload = {
      at: '2026-12-21T16:25:00Z',
      source: 'll2',
      launches: [{ ...makeLaunch('f9-scrub', T0 + 3 * HR, 'Go'), updated: '2026-12-21T16:32:00Z' }],
      recent: [],
    };
    await mod.reload();
    expect(mod.launchById('f9-scrub')?.net).toBe(new Date(T0 + 3 * HR).toISOString());
    expect(mod.launchById('f9-scrub')?.status).toBe('Go');

    // 3. Poll again at 19:30 (T-90m for 21:00), then a newer file (at 19:40 > 19:30) replaces it
    vi.setSystemTime(T0 + 90 * MIN); // 19:30
    filePayload = {
      at: '2026-12-21T19:40:00Z',
      source: 'll2',
      launches: [{ ...makeLaunch('f9-scrub', T0 + 4 * HR, 'Hold'), updated: '2026-12-21T19:38:00Z' }],
      recent: [],
    };
    await mod.nearT0(false);
    expect(mod.launchById('f9-scrub')?.net).toBe(new Date(T0 + 2 * HR).toISOString());
    await mod.reload();
    expect(mod.launchById('f9-scrub')?.net).toBe(new Date(T0 + 4 * HR).toISOString());
    expect(mod.launchById('f9-scrub')?.status).toBe('Hold');

    // 4. Poll again at 20:00, then a file (at 19:50 < 20:00) moves the launch into `recent` -> recent record wins
    vi.setSystemTime(T0 + 2 * HR); // 20:00
    await mod.nearT0(true);
    expect(mod.launchById('f9-scrub')?.status).toBe('TBC');
    filePayload = {
      at: '2026-12-21T19:50:00Z',
      source: 'll2',
      launches: [],
      recent: [{ ...makeLaunch('f9-scrub', T0, 'Success'), updated: '2026-12-21T19:45:00Z' }],
    };
    await mod.reload();
    expect(mod.launchById('f9-scrub')?.status).toBe('Success');
  });

  it('Finding 9: a hung direct request times out after 15 s, backs off (not CORS), and polling continues', async () => {
    const l = makeLaunch('f9-hang', T0, 'Go');
    let mode: 'hang' | 'ok' = 'hang';
    let fileSignalSeen: AbortSignal | undefined;

    const { mod, calls } = await setup(
      [l],
      T0 - 120 * MIN, // before T-90m checkpoint: setup makes 0 direct calls
      (id) => {
        if (mode === 'hang') return new Promise(() => {}); // never resolves
        return { ok: true, status: 200, json: async () => rawLL2(id, T0, 'In Flight') };
      },
      (url, init) => {
        if (url === 'data/launches.json') {
          fileSignalSeen = init?.signal ?? undefined;
          return { ok: true, status: 200, json: async () => ({ at: '2026-12-21T15:00:00Z', source: 'll2', launches: [l], recent: [] }) };
        }
        return undefined;
      },
    );

    // File fetch received an AbortSignal timeout
    expect(fileSignalSeen).toBeInstanceOf(AbortSignal);
    expect(calls).toHaveLength(0);

    // Start a hung direct poll at T-10m
    const t1 = T0 - 10 * MIN;
    vi.setSystemTime(t1);
    const p1 = mod.nearT0(false);
    expect(calls).toHaveLength(1);
    expect(calls[0].init?.signal).toBeInstanceOf(AbortSignal);

    // Advance 15 s -> timeout fires, releases `polling`, applies 5-min backoff (not CORS)
    await vi.advanceTimersByTimeAsync(15e3);
    expect(await p1).toBe(false);

    // Second consecutive timeout after 5-min backoff -> STILL backoff (10 min), NOT CORS disable
    const t2 = t1 + 15e3 + 5 * MIN;
    vi.setSystemTime(t2);
    const p2 = mod.nearT0(false);
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(15e3);
    expect(await p2).toBe(false);

    // After 10-min backoff, mock succeeds -> polling goes on cleanly
    mode = 'ok';
    vi.setSystemTime(t2 + 15e3 + 10 * MIN);
    expect(await mod.nearT0(false)).toBe(true);
    expect(calls).toHaveLength(3);
    expect(mod.launchById('f9-hang')?.status).toBe('In Flight');
  });

  it('Finding 13: an hour on Hold with tab switches uses at most 5 of 8, leaving room for T-10m, T-3m and T+1m', async () => {
    let status = 'Hold';
    const makeFile = (atIso: string) => ({
      at: atIso,
      source: 'll2',
      launches: [makeLaunch('f9-hold', T0, status)],
      recent: [],
    });
    let filePayload = makeFile('2026-12-21T16:50:00Z');

    const { mod, calls } = await setup(
      [makeLaunch('f9-hold', T0, 'Hold')],
      T0 - 55 * MIN, // 17:05
      id => ({ ok: true, status: 200, json: async () => rawLL2(id, T0, status) }),
      url => (url === 'data/launches.json' ? { ok: true, status: 200, json: async () => filePayload } : undefined),
    );
    expect(calls).toHaveLength(1);

    // Simulate Hold timer ticks and repeated tab switches from T-50m to T-15m
    for (let m = -50; m <= -15; m += 5) {
      vi.setSystemTime(T0 + m * MIN);
      await mod.nearT0(m % 10 !== 0);
    }
    // Hold + visibility calls capped at 5 of the 8-call hourly budget
    expect(calls).toHaveLength(5);

    // At T-11m the launch resumes (status -> Go) via launches.json
    status = 'Go';
    filePayload = makeFile('2026-12-21T17:49:00Z');
    vi.setSystemTime(T0 - 11 * MIN);
    await mod.reload();

    // T-10m, T-3m, and T+1m checkpoints all still have room in the remaining 3 slots
    for (const cp of [-10, -3, 1]) {
      vi.setSystemTime(T0 + cp * MIN);
      expect(await mod.nearT0(false), `checkpoint T${cp}m should fire`).toBe(true);
    }
    expect(calls).toHaveLength(8);
    expect(calls.slice(5).map(c => Math.round((c.at - T0) / MIN))).toEqual([-10, -3, 1]);
  });

  it('Finding 15: coming online reloads the file before the direct call and clears offline-caused backoff', async () => {
    const l = makeLaunch('f9-online', T0, 'Go');
    const order: string[] = [];
    let deferReload = false;
    let releaseReload!: () => void;
    let fileAt = '2026-12-21T16:00:00Z';
    let ll2FailOffline = true;

    const { mod, calls } = await setup(
      [l],
      T0 - 120 * MIN,
      id => {
        order.push('direct');
        if (ll2FailOffline) throw new TypeError('Failed to fetch');
        return { ok: true, status: 200, json: async () => rawLL2(id, T0, 'Go') };
      },
      async url => {
        if (url === 'data/launches.json') {
          order.push('file-start');
          if (deferReload) {
            await new Promise<void>(res => { releaseReload = res; });
          }
          order.push('file-end');
          return { ok: true, status: 200, json: async () => ({ at: fileAt, source: 'll2', launches: [l], recent: [] }) };
        }
        return undefined;
      },
    );
    expect(calls).toHaveLength(0);

    // Trigger an offline failure at T-10m -> sets 5-min offline backoff
    setOnline(false);
    vi.setSystemTime(T0 - 10 * MIN);
    expect(await mod.nearT0(false)).toBe(false);
    expect(calls).toHaveLength(1);

    // 1 minute later (still inside 5-min backoff), come back online with a deferred file reload
    order.length = 0;
    ll2FailOffline = false;
    deferReload = true;
    fileAt = '2026-12-21T17:50:00Z';
    setOnline(true);
    vi.setSystemTime(T0 - 9 * MIN);
    window.dispatchEvent(new Event('online'));
    for (let i = 0; i < 4; i++) await Promise.resolve();

    // File reload started, but direct call MUST wait until file reload finishes
    expect(order).toEqual(['file-start']);
    expect(calls).toHaveLength(1);

    // Release file reload -> file finishes FIRST, then offline backoff is cleared and direct call runs
    releaseReload();
    for (let i = 0; i < 30; i++) await Promise.resolve();
    expect(order).toEqual(['file-start', 'file-end', 'direct']);
    expect(calls).toHaveLength(2);

    // Return to tab (visibilitychange) also waits for file reload before considering a direct call
    order.length = 0;
    deferReload = true;
    fileAt = '2026-12-21T17:55:00Z';
    vi.setSystemTime(T0 - 5 * MIN);
    document.dispatchEvent(new Event('visibilitychange'));
    for (let i = 0; i < 6; i++) await Promise.resolve();
    expect(order).toEqual(['file-start']);
    expect(calls).toHaveLength(2);

    releaseReload();
    for (let i = 0; i < 30; i++) await Promise.resolve();
    expect(order).toEqual(['file-start', 'file-end', 'direct']);
    expect(calls).toHaveLength(3);
  });

  it('Finding 15: coming online does not clear a backoff caused by an online 429', async () => {
    const l = makeLaunch('f9-429', T0, 'Go');
    let status = 429;
    const { mod, calls } = await setup(
      [l],
      T0 - 120 * MIN,
      id => (status === 429
        ? { ok: false, status: 429, json: async () => ({}) }
        : { ok: true, status: 200, json: async () => rawLL2(id, T0, 'Go') }),
    );
    // Online 429 at T-10m -> 5-min backoff (not offline-caused)
    vi.setSystemTime(T0 - 10 * MIN);
    expect(await mod.nearT0(false)).toBe(false);
    expect(calls).toHaveLength(1);

    // Online event 1 min later does NOT clear the 429 backoff
    status = 200;
    vi.setSystemTime(T0 - 9 * MIN);
    window.dispatchEvent(new Event('online'));
    for (let i = 0; i < 30; i++) await Promise.resolve();
    expect(calls).toHaveLength(1);
  });

  it('Finding 19 leftover: HR to MIN at the same time in a direct poll adds a history row and raises sequence by one', async () => {
    const { seqOf } = await import('../src/launch/pack.mjs');
    const netIso = new Date(T0).toISOString();
    const initial = { ...makeLaunch('f9-prec', T0, 'Go'), prec: 'HR' };
    const initialHist = {
      v: 1,
      updated: '2026-12-21T15:00:00Z',
      'f9-prec': {
        first: netIso,
        seen: [['2026-12-21T15:00:00Z', netIso, 'HR', 'Go']],
        seq: 0,
      },
    };

    const { mod, calls } = await setup(
      [initial],
      T0 - 10 * MIN,
      id => ({
        ok: true,
        status: 200,
        json: async () => rawLL2(id, T0, 'Go', { net_precision: { abbrev: 'MIN', name: 'Minute' } }),
      }),
      url => (/history/.test(url) ? { ok: true, status: 200, json: async () => initialHist } : undefined),
    );

    expect(calls).toHaveLength(1);
    expect(mod.launchById('f9-prec')?.prec).toBe('MIN');
    const h = mod.launchHistory('f9-prec');
    expect(h).not.toBeNull();
    expect(h!.seen).toHaveLength(2);
    expect(h!.seen[1][1]).toBe(netIso);
    expect(h!.seen[1][2]).toBe('MIN');
    expect(h!.seen[1][3]).toBe('Go');
    expect(seqOf(h)).toBe(1);
  });
});
