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
});
