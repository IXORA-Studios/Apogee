// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const L = (net: string, status: string, updates: any[] = [], extra: Record<string, any> = {}) => ({
  id: 'f16', name: 'Starship | Flight 16', net, prec: 'MIN', status, tz: 'America/Chicago',
  updates, rocket: 'Starship', mission: 'Flight 16', site: 'Starbase', lat: 26, lon: -97, live: false,
  ...extra,
});

async function load(launch: any, history: any, at = '2026-12-20T21:07:00Z') {
  vi.resetModules();
  const launches = Array.isArray(launch) ? launch : [launch];
  (globalThis as any).fetch = vi.fn(async (u: string) => ({
    ok: true,
    status: 200,
    json: async () => (/history/.test(u) ? history : /cal\//.test(u) ? { feeds: [] } : { at, source: 'll2', launches, recent: [] }),
  }));
  const m = await import('../src/sky/launches');
  await m.loadLaunches();
  return m;
}

describe('scrubs', () => {
  beforeEach(() => { vi.useRealTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  it('a launch moved a day later during its countdown is a scrub, with the reason when Launch Library gives one', async () => {
    const now = Date.parse('2026-12-20T21:20:00Z');
    const l = L('2026-12-21T21:00:00Z', 'TBC', [{ t: '2026-12-20T21:02:00Z', text: 'Scrubbed for the day due to a leak on the pad.' }]);
    const m = await load(l, { f16: { first: '2026-12-20T21:00:00Z', seen: [['2026-12-20T20:47:00Z', '2026-12-20T21:10:45Z', 'MIN', 'Go'], ['2026-12-20T21:07:00Z', '2026-12-21T21:00:00Z', 'MIN', 'TBC']] } });
    const s = m.scrubOf(l as any, now);
    expect(s).not.toBeNull(); expect(s!.why).toMatch(/leak/);
    expect(m.liveEvents(now, now)![0].base).toBe('scrub');
  });
  it('a time moved days ahead of the countdown is not a scrub', async () => {
    const now = Date.parse('2026-12-18T12:00:00Z');
    const l = L('2026-12-21T21:00:00Z', 'TBC');
    const m = await load(l, { f16: { first: '2026-12-20T21:00:00Z', seen: [['2026-12-15T10:00:00Z', '2026-12-20T21:00:00Z', 'MIN', 'Go'], ['2026-12-18T11:00:00Z', '2026-12-21T21:00:00Z', 'MIN', 'TBC']] } });
    expect(m.scrubOf(l as any, now)).toBeNull();
  });
  it('a scrub stops counting as one after 18 hours', async () => {
    const now = Date.parse('2026-12-21T16:00:00Z');
    const l = L('2026-12-21T21:00:00Z', 'Go');
    const m = await load(l, { f16: { first: '2026-12-20T21:00:00Z', seen: [['2026-12-20T20:47:00Z', '2026-12-20T21:10:45Z', 'MIN', 'Go'], ['2026-12-20T21:07:00Z', '2026-12-21T21:00:00Z', 'MIN', 'TBC']] } });
    expect(m.scrubOf(l as any, now)).toBeNull();
  });

  // Finding 4: precision & status gating
  it('DAY->MIN, Month->MIN and TBD->Go are not scrubs', async () => {
    const now = Date.parse('2026-12-20T21:20:00Z');
    vi.useFakeTimers(); vi.setSystemTime(now);
    const l = L('2026-12-21T21:00:00Z', 'Go');

    // DAY -> MIN
    let m = await load(l, { f16: { first: '2026-12-20T21:00:00Z', seen: [
      ['2026-12-20T19:00:00Z', '2026-12-20T21:00:00Z', 'DAY', 'Go'],
      ['2026-12-20T21:05:00Z', '2026-12-21T21:00:00Z', 'MIN', 'Go'],
    ] } });
    expect(m.scrubOf(l as any, now)).toBeNull();

    // Month ('M') -> MIN
    m = await load(l, { f16: { first: '2026-12-20T21:00:00Z', seen: [
      ['2026-12-20T19:00:00Z', '2026-12-20T21:00:00Z', 'M', 'TBC'],
      ['2026-12-20T21:05:00Z', '2026-12-21T21:00:00Z', 'MIN', 'Go'],
    ] } });
    expect(m.scrubOf(l as any, now)).toBeNull();

    // Month ('Month') -> MIN
    m = await load(l, { f16: { first: '2026-12-20T21:00:00Z', seen: [
      ['2026-12-20T19:00:00Z', '2026-12-20T21:00:00Z', 'Month', 'Go'],
      ['2026-12-20T21:05:00Z', '2026-12-21T21:00:00Z', 'MIN', 'Go'],
    ] } });
    expect(m.scrubOf(l as any, now)).toBeNull();

    // TBD -> Go
    m = await load(l, { f16: { first: '2026-12-20T21:00:00Z', seen: [
      ['2026-12-20T19:00:00Z', '2026-12-20T21:00:00Z', 'MIN', 'TBD'],
      ['2026-12-20T21:05:00Z', '2026-12-21T21:00:00Z', 'MIN', 'Go'],
    ] } });
    expect(m.scrubOf(l as any, now)).toBeNull();

    // HR with TBC does not count, while HR with Go or Hold does
    m = await load(l, { f16: { first: '2026-12-20T21:00:00Z', seen: [
      ['2026-12-20T19:00:00Z', '2026-12-20T21:00:00Z', 'HR', 'TBC'],
      ['2026-12-20T21:05:00Z', '2026-12-21T21:00:00Z', 'MIN', 'TBC'],
    ] } });
    expect(m.scrubOf(l as any, now)).toBeNull();

    m = await load(l, { f16: { first: '2026-12-20T21:00:00Z', seen: [
      ['2026-12-20T19:00:00Z', '2026-12-20T21:00:00Z', 'HR', 'Go'],
      ['2026-12-20T21:05:00Z', '2026-12-21T21:00:00Z', 'MIN', 'TBC'],
    ] } });
    expect(m.scrubOf(l as any, now)?.kind).toBe('scrub');
  });

  it('a done status or In Flight is never a scrub', async () => {
    const now = Date.parse('2026-12-20T21:20:00Z');
    vi.useFakeTimers(); vi.setSystemTime(now);
    const hist = { f16: { first: '2026-12-20T21:00:00Z', seen: [
      ['2026-12-20T20:47:00Z', '2026-12-20T21:10:00Z', 'MIN', 'Go'],
      ['2026-12-20T21:07:00Z', '2026-12-21T21:00:00Z', 'MIN', 'TBC'],
    ] } };
    for (const status of ['Success', 'Failure', 'Partial Failure', 'In Flight']) {
      const l = L('2026-12-21T21:00:00Z', status);
      const m = await load(l, hist);
      expect(m.scrubOf(l as any, now)).toBeNull();
    }
  });

  // Finding 5: widened 6 h window with scrub/stand-down wording
  it('a stand-down seen at T-4h with scrub wording is a scrub (and without it is not)', async () => {
    const now = Date.parse('2026-12-20T17:30:00Z');
    vi.useFakeTimers(); vi.setSystemTime(now);
    const hist = { f16: { first: '2026-12-20T21:00:00Z', seen: [
      ['2026-12-20T15:00:00Z', '2026-12-20T21:00:00Z', 'MIN', 'Go'],
      ['2026-12-20T17:00:00Z', '2026-12-21T21:00:00Z', 'MIN', 'TBC'],
    ] } };

    const withWording = L('2026-12-21T21:00:00Z', 'TBC', [
      { t: '2026-12-20T16:55:00Z', text: 'Standing down from today due to upper-level winds.' },
    ]);
    let m = await load(withWording, hist);
    const s = m.scrubOf(withWording as any, now);
    expect(s).not.toBeNull();
    expect(s!.kind).toBe('scrub');
    expect(s!.why).toMatch(/upper-level winds/);

    const withoutWording = L('2026-12-21T21:00:00Z', 'TBC', [
      { t: '2026-12-20T16:55:00Z', text: 'Launch moved to tomorrow for extra checks.' },
    ]);
    m = await load(withoutWording, hist);
    expect(m.scrubOf(withoutWording as any, now)).toBeNull();
  });

  // Finding 5: 3 h clustering (scrub to +7d then firmed to tomorrow)
  it('a scrub to a week out, then firmed to tomorrow, is one scrub', async () => {
    const now = Date.parse('2026-12-20T23:00:00Z');
    vi.useFakeTimers(); vi.setSystemTime(now);
    const l = L('2026-12-21T21:00:00Z', 'TBC', [
      { t: '2026-12-20T21:05:00Z', text: 'Launch scrubbed due to ground support equipment.' },
    ]);
    const hist = { f16: { first: '2026-12-20T21:00:00Z', seen: [
      ['2026-12-20T20:45:00Z', '2026-12-20T21:00:00Z', 'MIN', 'Go'],
      ['2026-12-20T21:06:00Z', '2026-12-27T21:00:00Z', 'DAY', 'TBD'],
      ['2026-12-20T22:20:00Z', '2026-12-21T21:00:00Z', 'MIN', 'TBC'],
    ] } };
    const m = await load(l, hist);
    const s = m.scrubOf(l as any, now);
    expect(s).not.toBeNull();
    expect(s!.kind).toBe('scrub');
    expect(s!.was).toBe(Date.parse('2026-12-20T21:00:00Z'));
    expect(s!.at).toBe(Date.parse('2026-12-20T21:06:00Z'));
    expect(s!.why).toMatch(/ground support equipment/);
  });

  // Finding 5: sticky through later refinements until 18 h or next attempt's T-0
  it('tomorrow 21:00 refined to 22:30 keeps the label until 18 h or next T-0', async () => {
    const now = Date.parse('2026-12-21T06:00:00Z');
    vi.useFakeTimers(); vi.setSystemTime(now);
    const l = L('2026-12-21T22:30:00Z', 'Go', [
      { t: '2026-12-20T21:02:00Z', text: 'Scrubbed for weather.' },
    ]);
    const hist = { f16: { first: '2026-12-20T21:00:00Z', seen: [
      ['2026-12-20T20:47:00Z', '2026-12-20T21:00:00Z', 'MIN', 'Go'],
      ['2026-12-20T21:07:00Z', '2026-12-21T21:00:00Z', 'MIN', 'TBC'],
      ['2026-12-21T04:00:00Z', '2026-12-21T22:30:00Z', 'MIN', 'Go'],
    ] } };
    const m = await load(l, hist);
    const s = m.scrubOf(l as any, now);
    expect(s).not.toBeNull();
    expect(s!.was).toBe(Date.parse('2026-12-20T21:00:00Z'));
    expect(s!.kind).toBe('scrub');

    // Still sticky right before 18 h (including the reason posted 5 min before atObs)
    const before18h = Date.parse('2026-12-21T15:05:00Z');
    const s2 = m.scrubOf(l as any, before18h);
    expect(s2).not.toBeNull();
    expect(s2!.why).toBe('Scrubbed for weather');

    // Expires at 18 h
    expect(m.scrubOf(l as any, Date.parse('2026-12-21T15:07:00Z'))).toBeNull();

    // Also expires if the next attempt's T-0 arrives before 18 h
    const lEarly = L('2026-12-21T05:00:00Z', 'Go');
    const histEarly = { f16: { first: '2026-12-20T21:00:00Z', seen: [
      ['2026-12-20T20:47:00Z', '2026-12-20T21:00:00Z', 'MIN', 'Go'],
      ['2026-12-20T21:07:00Z', '2026-12-21T05:00:00Z', 'MIN', 'Go'],
    ] } };
    const mEarly = await load(lEarly, histEarly);
    expect(mEarly.scrubOf(lEarly as any, Date.parse('2026-12-21T04:59:00Z'))).not.toBeNull();
    expect(mEarly.scrubOf(lEarly as any, Date.parse('2026-12-21T05:00:00Z'))).toBeNull();
  });

  // Finding 24: reason wording, nearest update, future-dated updates/history ignored
  it('an update saying "weather is 90% go" is not a reason; picks nearest scrub update and ignores future records', async () => {
    const now = Date.parse('2026-12-20T21:20:00Z');
    vi.useFakeTimers(); vi.setSystemTime(now);
    const hist = { f16: { first: '2026-12-20T21:00:00Z', seen: [
      ['2026-12-20T20:47:00Z', '2026-12-20T21:00:00Z', 'MIN', 'Go'],
      ['2026-12-20T21:07:00Z', '2026-12-21T21:00:00Z', 'MIN', 'TBC'],
      // Future-dated history entry must be ignored
      ['2026-12-20T23:00:00Z', '2026-12-20T21:30:00Z', 'MIN', 'Go'],
    ] } };

    // Non-scrub updates must not attach as reason
    const lNonScrub = L('2026-12-21T21:00:00Z', 'TBC', [
      { t: '2026-12-20T21:05:00Z', text: 'Forecast says weather is 90% go for liftoff.' },
      { t: '2026-12-20T20:55:00Z', text: 'Propellant leak checks complete and abort-system ready.' },
      // Future-dated scrub update must be ignored
      { t: '2026-12-20T22:00:00Z', text: 'Scrubbed due to future clock skew.' },
    ]);
    let m = await load(lNonScrub, hist);
    const s1 = m.scrubOf(lNonScrub as any, now);
    expect(s1).not.toBeNull();
    expect(s1!.why).toBeNull();

    // Picks the scrub/stand-down/recycle/abort update nearest the transition (21:07)
    const lMulti = L('2026-12-21T21:00:00Z', 'TBC', [
      { t: '2026-12-20T21:15:00Z', text: 'Weather is 90% go for tomorrow.' },
      { t: '2026-12-20T21:06:00Z', text: 'Countdown aborted at T-30s due to valve sensor.' },
      { t: '2026-12-20T18:00:00Z', text: 'Earlier scrubbed rehearsal.' },
    ]);
    m = await load(lMulti, hist);
    const s2 = m.scrubOf(lMulti as any, now);
    expect(s2).not.toBeNull();
    expect(s2!.why).toMatch(/valve sensor/);
  });

  // D3: recycles (2 h to < 6 h) and wording ('Stood down' vs 'Recycled')
  it('D3: a 2 h to < 6 h move during countdown is a recycle, and render uses Stood down / Recycled', async () => {
    const now = Date.parse('2026-12-20T21:20:00Z');
    vi.useFakeTimers(); vi.setSystemTime(now);
    const lRecycle = L('2026-12-21T00:00:00Z', 'TBC');
    const m = await load(lRecycle, { f16: { first: '2026-12-20T21:00:00Z', seen: [
      ['2026-12-20T20:47:00Z', '2026-12-20T21:00:00Z', 'MIN', 'Go'],
      ['2026-12-20T21:07:00Z', '2026-12-21T00:00:00Z', 'MIN', 'TBC'],
    ] } });
    const s = m.scrubOf(lRecycle as any, now);
    expect(s).not.toBeNull();
    expect(s!.kind).toBe('recycle');
    const ev = m.liveEvents(now, now)![0];
    expect(ev.base).toBe('scrub');
    expect(ev.scrubKind).toBe('recycle');

    // Check D3 wording in render.js for both recycle and scrub (no "for today")
    const render = (await import('../src/proto/render.js')).default as any;
    const makeCtx = (r: any) => ({
      props: { scenario: 'Live', motion: true },
      state: { start: now, now, skyStart: now, passAlert: false, sel: null, skyPreview: false, skyLeft: false, amb: false, lead: 0, leadFrom: 0, leadN: 0 },
      lazy: {},
      wmap: () => ({}),
      passLabels: () => ({ r: 'N', he: 45, h: 'N', g: 'E' }),
      motionOn: () => true,
      swH: () => ({}),
      sheetPanelRef: () => () => {},
      sheetScrimRef: () => () => {},
      soundVals: () => ({}),
      fbVals: () => ({}),
      isStarlinkSel: () => false,
      ageOf: () => ({ t: '', stale: 'false' }),
      fzH: 400,
      ...r,
    });
    const recycleVals = makeCtx(render).renderVals();
    expect(recycleVals.statusWord).toBe('Recycled');
    expect(recycleVals.statusDetail).toMatch(/^Recycled · next attempt NET /);
    expect(recycleVals.cutCls).toBe('rose');

    const lScrub = L('2026-12-21T21:00:00Z', 'TBC');
    await load(lScrub, { f16: { first: '2026-12-20T21:00:00Z', seen: [
      ['2026-12-20T20:47:00Z', '2026-12-20T21:00:00Z', 'MIN', 'Go'],
      ['2026-12-20T21:07:00Z', '2026-12-21T21:00:00Z', 'MIN', 'TBC'],
    ] } });
    const render2 = (await import('../src/proto/render.js')).default as any;
    const scrubVals = makeCtx(render2).renderVals();
    expect(scrubVals.statusWord).toBe('Scrubbed');
    expect(scrubVals.statusDetail).toMatch(/^Stood down · next attempt NET /);
    expect(scrubVals.statusDetail).not.toContain('for today');
    expect(scrubVals.cutCls).toBe('rose');
  });

  it('recycles: 14:00 -> 16:30 seen at 11:30 is not a recycle without wording; seen at 13:40 is', async () => {
    const lEarly = L('2026-12-20T16:30:00Z', 'Go');
    const nowEarly = Date.parse('2026-12-20T11:45:00Z');
    vi.useFakeTimers(); vi.setSystemTime(nowEarly);
    let m = await load(lEarly, { f16: { first: '2026-12-20T14:00:00Z', seen: [
      ['2026-12-20T10:00:00Z', '2026-12-20T14:00:00Z', 'MIN', 'Go'],
      ['2026-12-20T11:30:00Z', '2026-12-20T16:30:00Z', 'MIN', 'Go'],
    ] } });
    expect(m.scrubOf(lEarly as any, nowEarly)).toBeNull();

    // Same move at 11:30 WITH recycle/scrub/stand-down wording counts as a recycle
    const lWithWording = L('2026-12-20T16:30:00Z', 'Go', [
      { t: '2026-12-20T11:25:00Z', text: 'Recycled to a later window due to upper-level winds.' },
    ]);
    m = await load(lWithWording, { f16: { first: '2026-12-20T14:00:00Z', seen: [
      ['2026-12-20T10:00:00Z', '2026-12-20T14:00:00Z', 'MIN', 'Go'],
      ['2026-12-20T11:30:00Z', '2026-12-20T16:30:00Z', 'MIN', 'Go'],
    ] } });
    expect(m.scrubOf(lWithWording as any, nowEarly)?.kind).toBe('recycle');

    // Same move seen at 13:40 (within 1 h of 14:00) without wording counts as a recycle
    const nowLate = Date.parse('2026-12-20T13:50:00Z');
    vi.setSystemTime(nowLate);
    m = await load(lEarly, { f16: { first: '2026-12-20T14:00:00Z', seen: [
      ['2026-12-20T10:00:00Z', '2026-12-20T14:00:00Z', 'MIN', 'Go'],
      ['2026-12-20T13:40:00Z', '2026-12-20T16:30:00Z', 'MIN', 'Go'],
    ] } });
    expect(m.scrubOf(lEarly as any, nowLate)?.kind).toBe('recycle');
  });

  // Finding 14: stale past launch yields hero to next future launch
  it('a stale 10:00 Go at 11:30 yields the hero to 11:45', async () => {
    const now = Date.parse('2026-12-20T11:30:00Z');
    vi.useFakeTimers(); vi.setSystemTime(now);
    const stale = L('2026-12-20T10:00:00Z', 'Go', [], { id: 'stale', mission: 'Stale Flight', live: false });
    const next = L('2026-12-20T11:45:00Z', 'Go', [], { id: 'next', mission: 'Next Flight', live: false });
    let m = await load([stale, next], {}, '2026-12-20T11:25:00Z');
    const evs = m.liveEvents(now, now)!;
    expect(evs[0].id).toBe('ll:next');

    // In Flight stays hero past 20 min
    const flying = L('2026-12-20T10:00:00Z', 'In Flight', [], { id: 'fly', mission: 'In Flight Mission', live: false });
    m = await load([flying, next], {}, '2026-12-20T11:25:00Z');
    expect(m.liveEvents(now, now)![0].id).toBe('ll:fly');

    // live: true stays hero past 20 min
    const webcast = L('2026-12-20T10:00:00Z', 'Go', [], { id: 'web', mission: 'Live Stream Mission', live: true });
    m = await load([webcast, next], {}, '2026-12-20T11:25:00Z');
    expect(m.liveEvents(now, now)![0].id).toBe('ll:web');

    // Hold at T+30 min with another launch at T+45 min stays the hero
    const holding = L('2026-12-20T11:00:00Z', 'Hold', [], { id: 'hold', mission: 'Holding Mission', live: false });
    m = await load([holding, next], {}, '2026-12-20T11:25:00Z');
    expect(m.liveEvents(now, now)![0].id).toBe('ll:hold');
  });

  // Finding 23: refetch history on its own when missing, failed, or older than launches.json
  it('refetches history on its own when missing, failed, or older than launches.json', async () => {
    const now = Date.parse('2026-12-20T21:20:00Z');
    vi.useFakeTimers(); vi.setSystemTime(now);
    const l = L('2026-12-21T21:00:00Z', 'TBC');
    const freshHist = {
      f16: {
        first: '2026-12-20T21:00:00Z',
        lastSeen: '2026-12-20T21:07:00Z',
        seen: [
          ['2026-12-20T20:47:00Z', '2026-12-20T21:00:00Z', 'MIN', 'Go'],
          ['2026-12-20T21:07:00Z', '2026-12-21T21:00:00Z', 'MIN', 'TBC'],
        ],
      },
    };

    // Case 1: initial history fetch failed -> reload refetches history even when launches.json is unchanged
    vi.resetModules();
    let histCalls = 0;
    (globalThis as any).fetch = vi.fn(async (u: string) => {
      if (/history/.test(u)) {
        histCalls++;
        if (histCalls === 1) return { ok: false, status: 503, json: async () => ({}) };
        return { ok: true, status: 200, json: async () => freshHist };
      }
      if (/cal\//.test(u)) return { ok: true, status: 200, json: async () => ({ feeds: [] }) };
      return { ok: true, status: 200, json: async () => ({ at: '2026-12-20T21:07:00Z', source: 'll2', launches: [l], recent: [] }) };
    });
    let m = await import('../src/sky/launches');
    await m.loadLaunches();
    expect(m.scrubOf(l as any, now)).toBeNull();
    await m.reload();
    expect(histCalls).toBe(2);
    expect(m.scrubOf(l as any, now)?.kind).toBe('scrub');

    // Case 2: history is older than launches.json -> reload refetches history even when launches.json is unchanged
    vi.resetModules();
    histCalls = 0;
    const staleHist = {
      f16: {
        first: '2026-12-20T21:00:00Z',
        lastSeen: '2026-12-20T20:47:00Z',
        seen: [['2026-12-20T20:47:00Z', '2026-12-20T21:00:00Z', 'MIN', 'Go']],
      },
    };
    (globalThis as any).fetch = vi.fn(async (u: string) => {
      if (/history/.test(u)) {
        histCalls++;
        return { ok: true, status: 200, json: async () => (histCalls === 1 ? staleHist : freshHist) };
      }
      if (/cal\//.test(u)) return { ok: true, status: 200, json: async () => ({ feeds: [] }) };
      return { ok: true, status: 200, json: async () => ({ at: '2026-12-20T21:07:00Z', source: 'll2', launches: [l], recent: [] }) };
    });
    m = await import('../src/sky/launches');
    await m.loadLaunches();
    expect(m.scrubOf(l as any, now)).toBeNull();
    await m.reload();
    expect(histCalls).toBe(2);
    expect(m.scrubOf(l as any, now)?.kind).toBe('scrub');
  });

  // Review #63 Finding 16 + Deployed: scrub/recycle outranks Hold everywhere; plain Hold unchanged; Deployed -> In Flight
  it('Finding 16: Hold + 24 h scrub reads Scrubbed in hero, Launches, watch list, LaunchDay card and calendar; Hold + 3 h reads Recycled; plain Hold unchanged', async () => {
    const { render, h } = await import('preact');
    const { eventSummary } = await import('../src/launch/ics.mjs');
    const now = Date.parse('2026-12-20T21:20:00Z');
    vi.useFakeTimers();
    vi.setSystemTime(now);
    localStorage.clear();

    const makeRenderCtx = (r: any) => ({
      props: { scenario: 'Live', motion: true, dark: true },
      state: { start: now, now, skyStart: now, passAlert: false, sel: null, skyPreview: false, skyLeft: false, amb: false, lead: 0, leadFrom: 0, leadN: 0, watched: {} },
      lazy: {},
      wmap: () => ({}),
      passLabels: () => ({ r: 'N', he: 45, h: 'N', g: 'E' }),
      motionOn: () => true,
      swH: () => ({}),
      sheetPanelRef: () => () => {},
      sheetScrimRef: () => () => {},
      soundVals: () => ({}),
      fbVals: () => ({}),
      isStarlinkSel: () => false,
      ageOf: () => ({ t: '', stale: 'false' }),
      dayStr: () => 'Mon',
      p2: (n: number) => String(n).padStart(2, '0'),
      fzH: 400,
      ...r,
    });

    // 1. Hold + 24 h move -> Scrubbed everywhere
    const lScrubHold = L('2026-12-21T21:00:00Z', 'Hold', [], { statusName: 'Launch on Hold' });
    const hScrubHold = {
      f16: {
        first: '2026-12-20T21:00:00Z',
        seen: [
          ['2026-12-20T20:47:00Z', '2026-12-20T21:00:00Z', 'MIN', 'Hold'],
          ['2026-12-20T21:07:00Z', '2026-12-21T21:00:00Z', 'MIN', 'Hold'],
        ],
      },
    };
    let m = await load(lScrubHold, hScrubHold);
    m.watch(lScrubHold as any);
    expect(m.liveEvents(now, now)![0].base).toBe('scrub');
    expect(m.liveEvents(now, now)![0].scrubKind).toBe('scrub');
    let renderMod = (await import('../src/proto/render.js')).default as any;
    let rv = makeRenderCtx(renderMod).renderVals();
    expect(rv.statusWord).toBe('Scrubbed');
    expect(rv.watchRows[0].tag).toBe('Scrubbed');

    let launchesTabMod = await import('../src/launch/LaunchesTab.js');
    expect(launchesTabMod.statusOf(lScrubHold as any, now)).toMatchObject({ word: 'Scrubbed', cut: 'amb' });
    const box = document.createElement('div');
    document.body.appendChild(box);
    try {
      render(h(launchesTabMod.LaunchesTab as any, { openId: 'f16', now, dark: true, onOpen: () => {} }), box);
      expect(box.textContent).toContain('Scrubbed');
      expect(box.textContent).not.toContain('Was T−0');
      expect(box.textContent).not.toContain('On hold');
      expect(box.querySelector('.lcdh')).toBeNull();
      expect(box.querySelector('.lcd')?.textContent).toMatch(/T−/);
    } finally {
      render(null, box);
      box.remove();
    }
    expect(eventSummary(lScrubHold as any, { history: hScrubHold, now })).toBe('Scrubbed · Starship Flight 16');

    // 2. Hold + 3 h move -> Recycled everywhere (and LaunchDay card does not show HOLD)
    localStorage.clear();
    const lRecycleHold = L('2026-12-21T00:00:00Z', 'Hold', [], { statusName: 'Launch on Hold' });
    const hRecycleHold = {
      f16: {
        first: '2026-12-20T21:00:00Z',
        seen: [
          ['2026-12-20T20:47:00Z', '2026-12-20T21:00:00Z', 'MIN', 'Hold'],
          ['2026-12-20T21:07:00Z', '2026-12-21T00:00:00Z', 'MIN', 'Hold'],
        ],
      },
    };
    m = await load(lRecycleHold, hRecycleHold);
    m.watch(lRecycleHold as any);
    expect(m.liveEvents(now, now)![0].base).toBe('scrub');
    expect(m.liveEvents(now, now)![0].scrubKind).toBe('recycle');
    renderMod = (await import('../src/proto/render.js')).default as any;
    rv = makeRenderCtx(renderMod).renderVals();
    expect(rv.statusWord).toBe('Recycled');
    expect(rv.watchRows[0].tag).toBe('Recycled');

    launchesTabMod = await import('../src/launch/LaunchesTab.js');
    expect(launchesTabMod.statusOf(lRecycleHold as any, now)).toMatchObject({ word: 'Recycled', cut: 'amb' });
    expect(eventSummary(lRecycleHold as any, { history: hRecycleHold, now })).toBe('Recycled · Starship Flight 16');

    const { LaunchDay } = await import('../src/launch/LaunchDay.js');
    const cardBox = document.createElement('div');
    document.body.appendChild(cardBox);
    try {
      render(h(LaunchDay as any, { l: lRecycleHold, dark: true }), cardBox);
      expect(cardBox.querySelector('.ldclock')?.textContent).not.toContain('HOLD');
      expect(cardBox.textContent).not.toContain('Holding. The count resumes');
    } finally {
      render(null, cardBox);
      cardBox.remove();
    }

    // 3. Plain Hold -> unchanged across hero, Launches page, watch list, LaunchDay card, and calendar
    localStorage.clear();
    const lPlainHold = L('2026-12-20T21:15:00Z', 'Hold', [], { statusName: 'Launch on Hold' });
    const hPlainHold = {
      f16: {
        first: '2026-12-20T21:15:00Z',
        seen: [['2026-12-20T20:47:00Z', '2026-12-20T21:15:00Z', 'MIN', 'Hold']],
      },
    };
    m = await load(lPlainHold, hPlainHold);
    m.watch(lPlainHold as any);
    expect(m.liveEvents(now, now)![0].base).toBe('hold');
    renderMod = (await import('../src/proto/render.js')).default as any;
    rv = makeRenderCtx(renderMod).renderVals();
    expect(rv.statusWord).toBe('Hold');
    expect(rv.watchRows[0].tag).toBe('Hold');

    launchesTabMod = await import('../src/launch/LaunchesTab.js');
    expect(launchesTabMod.statusOf(lPlainHold as any, now)).toEqual({ word: 'Hold', cut: 'amb' });
    const holdBox = document.createElement('div');
    document.body.appendChild(holdBox);
    try {
      render(h(launchesTabMod.LaunchesTab as any, { openId: 'f16', now, dark: true, onOpen: () => {} }), holdBox);
      expect(holdBox.querySelector('.lcdh')?.textContent).toBe('Hold');
      expect(holdBox.textContent).toContain('Was T−0');
    } finally {
      render(null, holdBox);
      holdBox.remove();
    }
    const holdCard = document.createElement('div');
    document.body.appendChild(holdCard);
    try {
      const { LaunchDay: LaunchDay2 } = await import('../src/launch/LaunchDay.js');
      render(h(LaunchDay2 as any, { l: lPlainHold, dark: true }), holdCard);
      expect(holdCard.querySelector('.ldclock')?.textContent).toBe('HOLD');
      expect(holdCard.textContent).toContain('Holding. The count resumes');
    } finally {
      render(null, holdCard);
      holdCard.remove();
    }
    expect(eventSummary(lPlainHold as any, { history: hPlainHold, now })).toBe('Hold · Starship Flight 16');

    // 4. In Flight still wins over both Hold and scrub
    const lFlying = L('2026-12-20T21:00:00Z', 'In Flight');
    m = await load(lFlying, hScrubHold);
    expect(m.liveEvents(now, now)![0].base).toBe('live');
  });

  it('PR #81 edge cases: Hold+webcast past T-0 stays Hold; recycled->Go->Hold is a new Hold; recycled->Go in final hour wins on Now and Launches', async () => {
    const { eventSummary } = await import('../src/launch/ics.mjs');
    vi.useFakeTimers();

    const makeRenderCtx = (r: any, nowMs: number) => ({
      props: { scenario: 'Live', motion: true, dark: true },
      state: { start: nowMs, now: nowMs, skyStart: nowMs, passAlert: false, sel: null, skyPreview: false, skyLeft: false, amb: false, lead: 0, leadFrom: 0, leadN: 0, watched: {} },
      lazy: {},
      wmap: () => ({}),
      passLabels: () => ({ r: 'N', he: 45, h: 'N', g: 'E' }),
      motionOn: () => true,
      swH: () => ({}),
      sheetPanelRef: () => () => {},
      sheetScrimRef: () => () => {},
      soundVals: () => ({}),
      fbVals: () => ({}),
      isStarlinkSel: () => false,
      ageOf: () => ({ t: '', stale: 'false' }),
      dayStr: () => 'Mon',
      p2: (n: number) => String(n).padStart(2, '0'),
      fzH: 400,
      ...r,
    });

    // 1. Plain Hold with webcast live (l.live: true) 5 min past old T-0 -> 'hold' on Now, "Hold" on Launches
    const tHoldPast = Date.parse('2026-12-20T21:00:00Z');
    const nowPast5m = tHoldPast + 5 * 60e3;
    vi.setSystemTime(nowPast5m);
    const lHoldWebcast = L(new Date(tHoldPast).toISOString(), 'Hold', [], { live: true });
    let m = await load(lHoldWebcast, {
      f16: {
        first: new Date(tHoldPast).toISOString(),
        seen: [['2026-12-20T20:50:00Z', new Date(tHoldPast).toISOString(), 'MIN', 'Hold']],
      },
    });
    expect(m.liveEvents(nowPast5m, nowPast5m)![0].base).toBe('hold');
    let launchesTabMod = await import('../src/launch/LaunchesTab.js');
    expect(launchesTabMod.statusOf(lHoldWebcast as any, nowPast5m)).toEqual({ word: 'Hold', cut: 'amb' });

    // 2. Recycled by 3 h, went back to Go, then Hold 5 min before the new T-0 -> "Hold" on Now, Launches, and calendar
    const nowBeforeNew = Date.parse('2026-12-20T23:55:00Z');
    vi.setSystemTime(nowBeforeNew);
    const lReheld = L('2026-12-21T00:00:00Z', 'Hold');
    const hReheld = {
      f16: {
        first: '2026-12-20T21:00:00Z',
        seen: [
          ['2026-12-20T20:47:00Z', '2026-12-20T21:00:00Z', 'MIN', 'Go'],
          ['2026-12-20T21:07:00Z', '2026-12-21T00:00:00Z', 'MIN', 'TBC'],
          ['2026-12-20T22:00:00Z', '2026-12-21T00:00:00Z', 'MIN', 'Go'],
          ['2026-12-20T23:54:00Z', '2026-12-21T00:00:00Z', 'MIN', 'Hold'],
        ],
      },
    };
    m = await load(lReheld, hReheld);
    expect(m.scrubOf(lReheld as any, nowBeforeNew)).toBeNull();
    expect(m.liveEvents(nowBeforeNew, nowBeforeNew)![0].base).toBe('hold');
    const renderMod = (await import('../src/proto/render.js')).default as any;
    expect(makeRenderCtx(renderMod, nowBeforeNew).renderVals().statusWord).toBe('Hold');
    launchesTabMod = await import('../src/launch/LaunchesTab.js');
    expect(launchesTabMod.statusOf(lReheld as any, nowBeforeNew)).toEqual({ word: 'Hold', cut: 'amb' });
    expect(eventSummary(lReheld as any, { history: hReheld, now: nowBeforeNew })).toBe('Hold · Starship Flight 16');

    // 3. Recycled by 3 h, Go, 5 min before the new T-0 -> 'go' on Now and "Go · final hour" on Launches
    const lRecycledGo = L('2026-12-21T00:00:00Z', 'Go');
    const hRecycledGo = {
      f16: {
        first: '2026-12-20T21:00:00Z',
        seen: [
          ['2026-12-20T20:47:00Z', '2026-12-20T21:00:00Z', 'MIN', 'Go'],
          ['2026-12-20T21:07:00Z', '2026-12-21T00:00:00Z', 'MIN', 'Go'],
        ],
      },
    };
    m = await load(lRecycledGo, hRecycledGo);
    expect(m.scrubOf(lRecycledGo as any, nowBeforeNew)?.kind).toBe('recycle');
    expect(m.liveEvents(nowBeforeNew, nowBeforeNew)![0].base).toBe('go');
    launchesTabMod = await import('../src/launch/LaunchesTab.js');
    expect(launchesTabMod.statusOf(lRecycledGo as any, nowBeforeNew)).toEqual({ word: 'Go · final hour', cut: 'lit', live: true });

    // 4. Hold moved by 24 h with only Hold entries at the new time -> still "Scrubbed" everywhere
    const nowAfterScrub = Date.parse('2026-12-20T21:20:00Z');
    vi.setSystemTime(nowAfterScrub);
    const lHoldOnly = L('2026-12-21T21:00:00Z', 'Hold');
    const hHoldOnly = {
      f16: {
        first: '2026-12-20T21:00:00Z',
        seen: [
          ['2026-12-20T20:47:00Z', '2026-12-20T21:00:00Z', 'MIN', 'Hold'],
          ['2026-12-20T21:07:00Z', '2026-12-21T21:00:00Z', 'MIN', 'Hold'],
          ['2026-12-20T21:15:00Z', '2026-12-21T21:00:00Z', 'SEC', 'Hold'],
        ],
      },
    };
    m = await load(lHoldOnly, hHoldOnly);
    expect(m.liveEvents(nowAfterScrub, nowAfterScrub)![0].base).toBe('scrub');
    const renderMod2 = (await import('../src/proto/render.js')).default as any;
    expect(makeRenderCtx(renderMod2, nowAfterScrub).renderVals().statusWord).toBe('Scrubbed');
    launchesTabMod = await import('../src/launch/LaunchesTab.js');
    expect(launchesTabMod.statusOf(lHoldOnly as any, nowAfterScrub)).toMatchObject({ word: 'Scrubbed', cut: 'amb' });
    expect(eventSummary(lHoldOnly as any, { history: hHoldOnly, now: nowAfterScrub })).toBe('Scrubbed · Starship Flight 16');
  });

  it('Deployed normalizes to In Flight in packLaunch, reads In flight in Launches and calendar, drops card after 2 h unless inPlan (Starship T+22.5h catch), and keeps stored Deployed history rows valid', async () => {
    const { packLaunch, isValidHistoryRow, sanitizeHistory } = await import('../src/launch/pack.mjs');
    const { eventSummary } = await import('../src/launch/ics.mjs');
    const { launchDayOn } = await import('../src/launch/LaunchDay.js');
    const t0 = Date.parse('2026-12-20T10:00:00Z');
    const now10h = t0 + 10 * 3600e3;
    vi.useFakeTimers();
    vi.setSystemTime(now10h);

    const rawDeployed = {
      id: 'dep-1',
      name: 'Falcon 9 Block 5 | CargoSat-1',
      net: new Date(t0).toISOString(),
      net_precision: { abbrev: 'MIN', name: 'Minute' },
      status: { abbrev: 'Deployed', name: 'Payload Deployed' },
      rocket: { configuration: { name: 'Falcon 9 Block 5' } },
      mission: { name: 'CargoSat-1' },
      pad: { name: 'SLC-40', location: { name: 'Cape Canaveral', timezone_name: 'America/New_York' } },
      timeline: [{ relative_time: 'PT55M', type: { abbrev: 'Payload deploy' } }],
    };
    const packed = packLaunch(rawDeployed);
    expect(packed.status).toBe('In Flight');
    expect(packed.statusName).toBe('Launch in Flight');

    // Stored history rows already written as "Deployed" remain valid
    const row = ['2026-12-20T15:00:00Z', new Date(t0).toISOString(), 'MIN', 'Deployed'];
    expect(isValidHistoryRow(row)).toBe(true);
    const cleaned = sanitizeHistory({ v: 1, updated: '2026-12-20T15:00:00Z', 'dep-1': { first: new Date(t0).toISOString(), seen: [row], seq: 1 } });
    expect(cleaned['dep-1'].seen).toEqual([row]);

    await load(packed, {});
    const { statusOf } = await import('../src/launch/LaunchesTab.js');
    expect(statusOf(packed as any, now10h)).toEqual({ word: 'In flight', cut: 'lit', live: true });
    expect(eventSummary(packed as any, { now: now10h })).toBe('In flight · CargoSat-1 · Falcon 9');
    // At T+10h (past 2 h and past its 55 min plan): no launch-day card
    expect(launchDayOn(packed as any, now10h)).toBe(false);
    // Within 2 h after T-0: card is shown
    expect(launchDayOn(packed as any, t0 + 90 * 60e3)).toBe(true);

    // Starship whose plan ends with a catch at T+22.5 h keeps the card at T+10 h
    const starship = packLaunch({
      ...rawDeployed,
      id: 'starship-catch',
      name: 'Starship | Flight 16',
      rocket: { configuration: { name: 'Starship' } },
      mission: { name: 'Flight 16' },
      timeline: [{ relative_time: 'PT22H30M', type: { abbrev: 'Ship catch' } }],
    });
    expect(starship.status).toBe('In Flight');
    expect(launchDayOn(starship as any, now10h)).toBe(true);
    // After plan end (T+22.5h + 15m margin): card turns off
    expect(launchDayOn(starship as any, t0 + 23 * 3600e3)).toBe(false);
  });
});
