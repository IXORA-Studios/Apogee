// @vitest-environment happy-dom
// On-demand loading of data/sats.json and tex/elevation.png: Launches and Explore start without either,
// search/Explore constellation views load sats.json once, moving to Now/In orbit loads both once,
// concurrent calls deduplicate, failed loads can be retried, and 10 s idle prefetches only on unmetered connections.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, h } from 'preact';
import { SAT_COLS } from '../src/sky/catalog';

const SAMPLE_SATS = {
  at: '2026-12-23T12:00:00Z',
  src: 'fixture',
  groups: ['stations', 'starlink'],
  cols: SAT_COLS,
  sats: [
    [25544, 'ISS (ZARYA)', '1998-067A', 1766150000, 15.5, 0.0004, 51.64, 120.1, 80.2, 280.3, 0.0001, 0.00002, 0, 0],
    [55001, 'STARLINK-31001', '2026-001A', 1766150000, 15.06, 0.0002, 53.16, 40.0, 90.0, 180.0, 0.0001, 0.00001, 0, 1],
  ],
};

class FakeImage {
  static loads: FakeImage[] = [];
  static autoLoad = true;
  static failNext = false;
  width = 4;
  height = 2;
  onload: (() => void) | null = null;
  onerror: ((e?: unknown) => void) | null = null;
  _src = '';
  get src() { return this._src; }
  set src(v: string) {
    this._src = v;
    FakeImage.loads.push(this);
    if (FakeImage.autoLoad) {
      queueMicrotask(() => {
        if (FakeImage.failNext) {
          FakeImage.failNext = false;
          this.onerror?.(new Error('image error'));
        } else {
          this.onload?.();
        }
      });
    }
  }
}

describe('load on need: data/sats.json and tex/elevation.png', () => {
  const origImage = globalThis.Image;
  const origConn = Object.getOwnPropertyDescriptor(navigator, 'connection');
  let container: HTMLDivElement | null = null;

  const setConn = (val: unknown) => {
    Object.defineProperty(navigator, 'connection', { configurable: true, value: val });
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 11, 23, 12, 0, 0));
    vi.resetModules();
    localStorage.clear();
    FakeImage.loads = [];
    FakeImage.autoLoad = true;
    FakeImage.failNext = false;
    (globalThis as any).Image = FakeImage;
    setConn(undefined);
    location.hash = '';
  });

  afterEach(() => {
    if (container) {
      render(null, container);
      container.remove();
      container = null;
    }
    vi.useRealTimers();
    vi.restoreAllMocks();
    (globalThis as any).Image = origImage;
    if (origConn) Object.defineProperty(navigator, 'connection', origConn);
    else delete (navigator as any).connection;
    location.hash = '';
  });

  function mockNetwork(satsHandler?: () => Promise<Response> | Response) {
    const urls: string[] = [];
    (globalThis as any).fetch = vi.fn(async (u: string) => {
      const url = String(u);
      urls.push(url);
      if (/sats\.json/.test(url)) {
        return satsHandler ? await satsHandler() : new Response(JSON.stringify(SAMPLE_SATS), { status: 200 });
      }
      if (/fleet\.json/.test(url)) return new Response(JSON.stringify({ boosters: [], configs: [] }), { status: 200 });
      if (/history/.test(url)) return new Response(JSON.stringify({}), { status: 200 });
      if (/stations\.json/.test(url)) return new Response(JSON.stringify({}), { status: 200 });
      if (/cal\//.test(url)) return new Response(JSON.stringify({ feeds: [] }), { status: 200 });
      if (/launches\.json/.test(url)) return new Response(JSON.stringify({ at: '2026-12-23T12:00:00Z', source: 'll2', launches: [], recent: [] }), { status: 200 });
      return new Response(JSON.stringify({}), { status: 200 });
    });
    return {
      urls,
      satCalls: () => urls.filter(u => /sats\.json/.test(u)).length,
      texCalls: () => FakeImage.loads.filter(i => /elevation\.png/.test(i.src)).length,
    };
  }

  async function mountLogic(tab: string) {
    const { Logic } = await import('../src/proto/logic.js');
    let inst: any = null;
    class Host extends Logic {
      constructor(p: any) { super(p); inst = this; }
      render() {
        const v = this.renderVals();
        return h('div', { ref: v.rootRef, 'data-tab': this.state.tab },
          v.tabExplore && v.ExploreC ? h(v.ExploreC, { say: v.sayFn, dark: v.darkOn }) : null,
        );
      }
    }
    container = document.createElement('div');
    document.body.appendChild(container);
    render(h(Host as any, { tab, scenario: 'Live', motion: false }), container);
    return inst;
  }

  it('needCatalog deduplicates concurrent calls, skips once loaded, starts 2 h refresh, and retries after failure', async () => {
    let release!: () => void;
    let mode: 'defer' | 'fail' | 'ok' = 'defer';
    const net = mockNetwork(async () => {
      if (mode === 'defer') {
        await new Promise<void>(r => { release = r; });
        return new Response(JSON.stringify(SAMPLE_SATS), { status: 200 });
      }
      if (mode === 'fail') return new Response('err', { status: 503 });
      return new Response(JSON.stringify(SAMPLE_SATS), { status: 200 });
    });

    const cat = await import('../src/sky/catalog');

    // Two concurrent calls make one request
    const p1 = cat.needCatalog();
    const p2 = cat.needCatalog();
    expect(net.satCalls()).toBe(1);
    release();
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).not.toBeNull();
    expect(r2).toBe(r1);
    expect(cat.catalog()?.n).toBe(2);

    // Later calls do nothing once loaded
    await cat.needCatalog();
    await cat.needCatalog();
    expect(net.satCalls()).toBe(1);

    // 2-hour timer refreshes the catalog automatically
    mode = 'ok';
    await vi.advanceTimersByTimeAsync(2 * 3600e3);
    expect(net.satCalls()).toBe(2);

    // Fresh module: a failed load can be tried again
    vi.resetModules();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const net2 = mockNetwork(() => (mode === 'fail'
      ? new Response('down', { status: 503 })
      : new Response(JSON.stringify(SAMPLE_SATS), { status: 200 })));
    mode = 'fail';
    const cat2 = await import('../src/sky/catalog');
    expect(await cat2.needCatalog()).toBeNull();
    expect(cat2.catalog()).toBeNull();
    expect(net2.satCalls()).toBe(1);

    mode = 'ok';
    const retried = await cat2.needCatalog();
    expect(retried?.n).toBe(2);
    expect(net2.satCalls()).toBe(2);
    warnSpy.mockRestore();
  });

  it('Launches and Explore front page start with neither file; search from Launches loads sats once; moving to In orbit loads both once', async () => {
    const net = mockNetwork();

    // 1. Launches starts with neither sats.json nor elevation.png
    location.hash = '#launches';
    const inst = await mountLogic('Launches');
    await Promise.resolve();
    expect(net.satCalls()).toBe(0);
    expect(net.texCalls()).toBe(0);

    // 2. Opening search from Launches loads sats.json once (and not elevation.png)
    inst.openPal('all');
    await Promise.resolve();
    await Promise.resolve();
    expect(net.satCalls()).toBe(1);
    expect(net.texCalls()).toBe(0);

    // Opening search again does not re-fetch sats.json
    inst.openPal('orbit');
    await Promise.resolve();
    expect(net.satCalls()).toBe(1);

    // 3. Moving from Launches to In orbit loads elevation.png once (sats.json already loaded -> stays 1)
    inst.tabGo('orbit');
    await Promise.resolve();
    await Promise.resolve();
    expect(net.satCalls()).toBe(1);
    expect(net.texCalls()).toBe(1);

    // Moving away and back does not re-fetch either file
    inst.tabGo('launches');
    inst.tabGo('orbit');
    await Promise.resolve();
    expect(net.satCalls()).toBe(1);
    expect(net.texCalls()).toBe(1);
  });

  it('Explore front page starts with neither file; moving to In orbit loads both once; Starlink page in Explore loads sats.json once', async () => {
    const net = mockNetwork();

    // Explore front page (#explore) loads neither sats.json nor elevation.png
    location.hash = '#explore';
    const inst = await mountLogic('Explore');
    await inst.loadExplore();
    await Promise.resolve();
    await Promise.resolve();
    expect(net.satCalls()).toBe(0);
    expect(net.texCalls()).toBe(0);

    // Navigating to In orbit from Explore loads both once
    inst.tabGo('orbit');
    await Promise.resolve();
    await Promise.resolve();
    expect(net.satCalls()).toBe(1);
    expect(net.texCalls()).toBe(1);

    // Fresh start on Explore front page -> opening #explore/mission/starlink loads sats.json once (and not elevation.png)
    render(null, container!);
    container!.remove();
    container = null;
    vi.resetModules();
    FakeImage.loads = [];
    const net2 = mockNetwork();
    location.hash = '#explore/mission/starlink';
    const inst2 = await mountLogic('Explore');
    await inst2.loadExplore();
    await Promise.resolve();
    await Promise.resolve();
    expect(net2.satCalls()).toBe(1);
    expect(net2.texCalls()).toBe(0);
  });

  it('failed height map load can be retried; 10 s idle prefetches both only on unmetered connection without data saver', async () => {
    const net = mockNetwork();

    // Metered / unknown connection: 10 s idle on Launches loads neither
    setConn({ type: 'cellular', saveData: false });
    location.hash = '#launches';
    const inst1 = await mountLogic('Launches');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(net.satCalls()).toBe(0);
    expect(net.texCalls()).toBe(0);

    // Data saver on Wi-Fi: still loads neither
    render(null, container!);
    container!.remove();
    container = null;
    setConn({ type: 'wifi', saveData: true });
    await mountLogic('Launches');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(net.satCalls()).toBe(0);
    expect(net.texCalls()).toBe(0);

    // Unmetered Wi-Fi without data saver: 10 s idle loads both once
    render(null, container!);
    container!.remove();
    container = null;
    setConn({ type: 'wifi', saveData: false });
    await mountLogic('Launches');
    await vi.advanceTimersByTimeAsync(9_999);
    expect(net.satCalls()).toBe(0);
    expect(net.texCalls()).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(net.satCalls()).toBe(1);
    expect(net.texCalls()).toBe(1);

    // Failed elevation.png load can be retried
    render(null, container!);
    container!.remove();
    container = null;
    FakeImage.loads = [];
    FakeImage.failNext = true;
    setConn(undefined);
    const instFail = await mountLogic('Launches');
    instFail.needTex();
    await Promise.resolve();
    expect(FakeImage.loads).toHaveLength(1);
    expect(instFail.texImg).toBeUndefined();
    // Retry succeeds
    instFail.needTex();
    await Promise.resolve();
    expect(FakeImage.loads).toHaveLength(2);
    expect(instFail.texImg).toBeDefined();
    // Subsequent calls are no-ops
    instFail.needTex();
    expect(FakeImage.loads).toHaveLength(2);
    void inst1;
  });
});
