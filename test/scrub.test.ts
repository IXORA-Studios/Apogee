// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from 'vitest';

const L = (net: string, status: string, updates: any[] = []) => ({ id: 'f16', name: 'Starship | Flight 16', net, prec: 'MIN', status, tz: 'America/Chicago', updates, rocket: 'Starship', mission: 'Flight 16', site: 'Starbase', lat: 26, lon: -97 });

async function load(launch: any, history: any) {
  vi.resetModules();
  (globalThis as any).fetch = vi.fn(async (u: string) => ({ ok: true, status: 200, json: async () => (/history/.test(u) ? history : /cal\//.test(u) ? { feeds: [] } : { at: '2026-12-20T21:07:00Z', source: 'll2', launches: [launch], recent: [] }) }));
  const m = await import('../src/sky/launches');
  await m.loadLaunches();
  return m;
}

describe('scrubs', () => {
  beforeEach(() => { vi.useRealTimers(); });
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
});
