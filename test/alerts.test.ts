// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, h } from 'preact';

const makeLaunch = (net: string, status: string, extra: Record<string, any> = {}) => ({
  id: 'f16',
  name: 'Starship | Flight 16',
  mission: 'Flight 16',
  rocket: 'Starship',
  provider: 'SpaceX',
  providerAbbr: 'SpX',
  net,
  prec: 'MIN',
  status,
  tz: 'America/Chicago',
  site: 'Starbase',
  lat: 26,
  lon: -97,
  live: false,
  updates: [],
  ...extra,
});

describe('watch alerts (#48 finding 10)', () => {
  let notifs: { title: string; body: string }[];
  let container: HTMLDivElement | null = null;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.parse('2026-12-20T18:00:00Z'));
    vi.resetModules();
    localStorage.clear();
    notifs = [];

    class FakeNotification {
      static permission = 'granted';
      static requestPermission = vi.fn(async () => 'granted');
      constructor(title: string, opts: { body?: string } = {}) {
        notifs.push({ title, body: opts.body || '' });
      }
    }
    (window as any).Notification = FakeNotification;
    (globalThis as any).Notification = FakeNotification;
    localStorage.setItem('apogee.notify', '1');
  });

  afterEach(() => {
    if (container) {
      render(null, container);
      container.remove();
      container = null;
    }
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function setup(initialLaunch: any, initialHist: any = {}) {
    let curLaunches = [initialLaunch];
    let curHist = initialHist;
    let curAt = '2026-12-20T18:00:00Z';
    (globalThis as any).fetch = vi.fn(async (u: string) => ({
      ok: true,
      status: 200,
      json: async () => (/history/.test(u) ? curHist : /cal\//.test(u) ? { feeds: [] } : { at: curAt, source: 'll2', launches: curLaunches, recent: [] }),
    }));
    const launches = await import('../src/sky/launches');
    await launches.loadLaunches();
    const alerts = await import('../src/launch/alerts.js');
    return {
      launches,
      alerts,
      async update(nextLaunch: any, at: string, nextHist?: any) {
        curLaunches = [nextLaunch];
        curAt = at;
        if (nextHist !== undefined) curHist = nextHist;
        await launches.reload();
      },
    };
  }

  it('moved switch off means no alert even for a large move', async () => {
    const l0 = makeLaunch('2026-12-20T21:00:00Z', 'Go');
    const env = await setup(l0);
    env.launches.watch(l0 as any);
    env.launches.setWatch('f16', { nmoved: false });

    await env.update(makeLaunch('2026-12-20T21:45:00Z', 'Go'), '2026-12-20T18:10:00Z');
    env.alerts.checkWatchAlerts(Date.now());
    expect(notifs).toHaveLength(0);
  });

  it('a 3-minute refinement gives no alert; >= 10 min alerts once and advances the baseline', async () => {
    const l0 = makeLaunch('2026-12-20T21:00:00Z', 'Go');
    const env = await setup(l0);
    env.launches.watch(l0 as any);

    // 3-minute refinement -> no alert, baseline stays 21:00
    await env.update(makeLaunch('2026-12-20T21:03:00Z', 'Go'), '2026-12-20T18:05:00Z');
    env.alerts.checkWatchAlerts(Date.now());
    expect(notifs).toHaveLength(0);
    expect(env.launches.readWatch().f16.net).toBe('2026-12-20T21:00:00Z');

    // Move to 21:15 (+15 min from 21:00 baseline) -> alerts once and advances baseline to 21:15
    await env.update(makeLaunch('2026-12-20T21:15:00Z', 'Go'), '2026-12-20T18:10:00Z');
    env.alerts.checkWatchAlerts(Date.now());
    expect(notifs).toHaveLength(1);
    expect(notifs[0].body).toMatch(/^Moved to /);
    expect(env.launches.readWatch().f16.net).toBe('2026-12-20T21:15:00Z');

    // Another 3-minute refinement (21:18, only 3 min from new baseline 21:15) -> no alert
    await env.update(makeLaunch('2026-12-20T21:18:00Z', 'Go'), '2026-12-20T18:15:00Z');
    env.alerts.checkWatchAlerts(Date.now());
    expect(notifs).toHaveLength(1);
  });

  it('one hold gives one alert, a second hold episode alerts again, and hold switch off suppresses hold/scrub alerts', async () => {
    const l0 = makeLaunch('2026-12-20T21:00:00Z', 'Go');
    const env = await setup(l0);
    env.launches.watch(l0 as any);

    // Enter Hold (episode 1) -> fires once across repeated checks
    await env.update(makeLaunch('2026-12-20T21:00:00Z', 'Hold'), '2026-12-20T18:05:00Z');
    env.alerts.checkWatchAlerts(Date.now());
    env.alerts.checkWatchAlerts(Date.now() + 15000);
    env.alerts.checkWatchAlerts(Date.now() + 30000);
    expect(notifs).toHaveLength(1);
    expect(notifs[0].body).toMatch(/^Holding/);

    // Resume Go, then enter a second Hold (episode 2) -> fires once for episode 2
    await env.update(makeLaunch('2026-12-20T21:00:00Z', 'Go'), '2026-12-20T18:10:00Z');
    env.alerts.checkWatchAlerts(Date.now());
    await env.update(makeLaunch('2026-12-20T21:00:00Z', 'Hold'), '2026-12-20T18:15:00Z');
    env.alerts.checkWatchAlerts(Date.now());
    env.alerts.checkWatchAlerts(Date.now() + 15000);
    expect(notifs).toHaveLength(2);

    // Turn hold switch off -> a third Hold gives no alert
    env.launches.setWatch('f16', { nhold: false });
    await env.update(makeLaunch('2026-12-20T21:00:00Z', 'Go'), '2026-12-20T18:20:00Z');
    env.alerts.checkWatchAlerts(Date.now());
    await env.update(makeLaunch('2026-12-20T21:00:00Z', 'Hold'), '2026-12-20T18:25:00Z');
    env.alerts.checkWatchAlerts(Date.now());
    expect(notifs).toHaveLength(2);
  });

  it('scrub alerts fire once per episode with existing wording and advance the baseline (no duplicate Moved)', async () => {
    const now = Date.parse('2026-12-20T21:10:00Z');
    vi.setSystemTime(now);
    const l0 = makeLaunch('2026-12-20T21:00:00Z', 'Go');
    const env = await setup(l0, {
      v: 1,
      updated: '2026-12-20T20:47:00Z',
      f16: { first: '2026-12-20T21:00:00Z', seen: [['2026-12-20T20:47:00Z', '2026-12-20T21:00:00Z', 'MIN', 'Go']] },
    });
    env.launches.watch(l0 as any);

    const scrubbed = makeLaunch('2026-12-21T21:00:00Z', 'TBC', {
      updates: [{ t: '2026-12-20T21:05:00Z', text: 'Scrubbed due to upper-level winds.' }],
    });
    await env.update(scrubbed, '2026-12-20T21:07:00Z', {
      v: 1,
      updated: '2026-12-20T21:07:00Z',
      f16: {
        first: '2026-12-20T21:00:00Z',
        seen: [
          ['2026-12-20T20:47:00Z', '2026-12-20T21:00:00Z', 'MIN', 'Go'],
          ['2026-12-20T21:07:00Z', '2026-12-21T21:00:00Z', 'MIN', 'TBC'],
        ],
      },
    });
    env.alerts.checkWatchAlerts(now);
    env.alerts.checkWatchAlerts(now + 15000);
    expect(notifs).toHaveLength(1);
    expect(notifs[0].body).toMatch(/upper-level winds · next attempt NET /);
    expect(env.launches.readWatch().f16.net).toBe('2026-12-21T21:00:00Z');
  });

  it('alerts fire with the Now tab open (via always-mounted Logic lifecycle, without LaunchesTab)', async () => {
    const l0 = makeLaunch('2026-12-20T21:00:00Z', 'Go');
    const env = await setup(l0);
    env.launches.watch(l0 as any);

    const { Logic } = await import('../src/proto/logic.js');
    class NowHost extends Logic {
      render() { return h('div', { 'data-tab': this.state.tab }, 'now'); }
    }
    container = document.createElement('div');
    document.body.appendChild(container);
    render(h(NowHost as any, { tab: 'Now', scenario: 'Live', motion: false }), container);
    expect(container.firstElementChild?.getAttribute('data-tab')).toBe('now');

    // Launch moves by 30 minutes while user stays on Now tab -> Logic triggers watch alert!
    await env.update(makeLaunch('2026-12-20T21:30:00Z', 'Go'), '2026-12-20T18:10:00Z');
    expect(notifs).toHaveLength(1);
    expect(notifs[0].body).toMatch(/^Moved to /);

    // Also test time-based 1-hour reminder firing on Now tab when frozen clock advances
    vi.setSystemTime(Date.parse('2026-12-20T20:35:00Z'));
    vi.advanceTimersByTime(15000);
    expect(notifs).toHaveLength(2);
    expect(notifs[1].body).toMatch(/^Liftoff in an hour,/);
  });
});
