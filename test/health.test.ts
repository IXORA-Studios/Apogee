// @vitest-environment happy-dom
// Code-health guards (#48 G8: findings 18, 27, 28):
// - Proto mixin & template contract: no duplicate keys, expected method set, every template v.<key> supplied by renderVals().
// - Unmount cleanup & double-tap homeFlow guard.
// - Baked catch heights with absolute sanity range checks (booster 30–150 m, catch 30–200 m), and Starbase part validation without throwing or leaking GL buffers.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render as preactRender, h } from 'preact';
import { Logic } from '../src/proto/logic.js';
import routes from '../src/proto/routes.js';
import globe from '../src/proto/globe.js';
import settings from '../src/proto/settings.js';
import light from '../src/proto/light.js';
import planet from '../src/proto/planet.js';
import globeShaders from '../src/proto/globe-shaders.js';
import renderMixin from '../src/proto/render.js';
import motion from '../src/proto/motion.js';
import { go, openSearch } from '../src/nav.js';
import { watch as watchLaunch, unwatch as unwatchLaunch } from '../src/sky/launches';
import { STACK, CATCH, SCATCH, STACK_DEF, CATCH_DEF, SCATCH_DEF, setStack, setCatch } from '../src/close/flight.js';
import { Starbase, validPart } from '../src/close/starbase.js';

const ROOT = resolve(__dirname, '..');

const MIXINS: [string, Record<string, unknown>][] = [
  ['routes', routes],
  ['globe', globe],
  ['settings', settings],
  ['light', light],
  ['planet', planet],
  ['globe-shaders', globeShaders],
  ['render', renderMixin],
  ['motion', motion],
];

const LOGIC_OWN = [
  'constructor',
  'componentDidMount',
  'componentWillUnmount',
  'componentDidUpdate',
  'motionOn',
  'lowPower',
  'lowFrost',
  'kick',
  'poke',
];

const EXPECTED_METHODS = [
  ...LOGIC_OWN,
  // routes.js
  'setTitle', 'openPath', 'scrollSnap', 'restoreScroll', 'scrollTop', 'saveTab', 'placeLabel',
  'tabGo', 'navGo', 'backRet', 'loadExplore', 'loadSearch', 'palOrigin', 'openPal', 'placeDoor',
  // globe.js
  'gKick', 'lpSel', 'leaveClose', 'enterRp', 'exitRp', 'lpSetT', 'lpTime', 'orbObjs', 'catFacts', 'catObj',
  'isStarlinkSel', 'pickCat', 'isHidden', 'toggleHide', 'groupDefs', 'groupStats', 'planes',
  'hiddenGroups', 'pickAt', 'satPos', 'inertialPos', 'gUnproj', 'gAim', 'gZoomTo', 'gPt',
  'deselect', 'gBasis', 'gInit', 'gAux', 'gMode', 'gStart', 'gStop', 'openClose', 'panelR',
  'gFrame', 'swOpts', 'gDrawOverPJ', 'gDrawOver', 'gDrawLaunch', 'lpOd',
  // settings.js
  'fbVals', 'soundVals', 'homeFlow', 'ageOf', 'say', 'enterAmb', 'exitAmb', 'releaseWake',
  // light.js
  'rel', 'measure', 'shade', 'step', 'swOn', 'wmap', 'swH', 'caustic', 'stepSwitch',
  'barTo', 'scEl', 'stepScroll',
  // planet.js
  'queueLimb', 'drawOrb', 'drawTopo', 'passGeo', 'compass', 'passLabels', 'skySvg',
  'paintSky', 'drawLimb', 'limbPx',
  // globe-shaders.js
  'gShader', 'gPartVS', 'gPartFS',
  // render.js
  'nsSlide', 'sideW', 'p2', 'hms', 'siteTime', 'siteDay', 'dayStr', 'inStr', 'frac',
  'profile', 'renderVals',
  // motion.js
  '_mClearTimers', '_mAddTimer', '_mRemovePearl', '_mCancelAnims', '_mDetachOff',
  'toggleMore', 'openMore', 'closeMore', '_shInit', 'sheetPanelRef', 'sheetScrimRef',
  '_openPanel', '_closePanel', 'openAbout', 'closeAbout', 'openFb', 'closeFb', 'cleanupMotion',
];

describe('Finding 18: proto mixins and template contract', () => {
  it('has no duplicate method names across proto mixins and Logic own methods', () => {
    const owner = new Map<string, string>();
    const dupes: string[] = [];
    for (const k of LOGIC_OWN) owner.set(k, 'Logic');

    const forbidden = new Set([
      'render', 'constructor', 'componentDidMount', 'componentWillUnmount',
      'componentDidUpdate', 'shouldComponentUpdate', 'componentDidCatch',
    ]);

    for (const [name, mod] of MIXINS) {
      for (const k of Object.keys(mod)) {
        expect(forbidden.has(k), `mixin ${name} must not define lifecycle/render method "${k}"`).toBe(false);
        if (owner.has(k)) dupes.push(`${k} (${owner.get(k)} vs ${name})`);
        else owner.set(k, name);
      }
    }
    expect(dupes).toEqual([]);
  });

  it('exposes the exact expected method set on Logic.prototype', () => {
    const actual = Object.getOwnPropertyNames(Logic.prototype).sort();
    const expected = [...EXPECTED_METHODS].sort();
    expect(actual).toEqual(expected);
    // Dead method removed in Finding 27
    expect((Logic.prototype as any).bodyTop).toBeUndefined();
  });

  it('supplies every v.<key> read by src/proto/template.js from renderVals()', () => {
    const tpl = readFileSync(resolve(ROOT, 'src/proto/template.js'), 'utf8');
    const keys = new Set<string>();
    for (const m of tpl.matchAll(/\bv\.([a-zA-Z_$][a-zA-Z0-9_$]*)/g)) keys.add(m[1]);
    expect(keys.size).toBeGreaterThan(200);

    for (const tab of ['now', 'launches', 'orbit', 'explore']) {
      const inst = new Logic({ tab, scenario: 'Hours out (confirmed)', motion: true });
      const vals = inst.renderVals();
      const missing = [...keys].filter(k => !(k in vals));
      expect(missing, `missing keys on tab "${tab}"`).toEqual([]);
    }
  });
});

describe('Finding 27: unmount cleanup and homeFlow double-tap guard', () => {
  let container: HTMLDivElement | null = null;
  const origRO = globalThis.ResizeObserver;
  const origGeo = Object.getOwnPropertyDescriptor(navigator, 'geolocation');

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
  });

  afterEach(() => {
    if (container) { preactRender(null, container); container.remove(); container = null; }
    vi.useRealTimers();
    globalThis.ResizeObserver = origRO;
    if (origGeo) Object.defineProperty(navigator, 'geolocation', origGeo);
    else delete (navigator as any).geolocation;
    delete (window as any).__apogeeClose;
  });

  it('cleans up offWW, nav/palette handlers, sideEl scroll listener, fzRO, and closeV on unmount', () => {
    const disconnected: any[] = [];
    class MockRO {
      cb: any;
      constructor(cb: any) { this.cb = cb; }
      observe() {}
      disconnect() { disconnected.push(this); }
    }
    globalThis.ResizeObserver = MockRO as any;

    let inst: any = null;
    class Host extends Logic {
      constructor(p: any) { super(p); inst = this; }
      render() {
        const v = this.renderVals();
        return h('div', { ref: v.rootRef },
          h('div', { ref: v.sideRef }),
          h('div', { ref: v.fzRef }),
        );
      }
    }

    container = document.createElement('div');
    document.body.appendChild(container);
    preactRender(h(Host, { scenario: 'Hours out (confirmed)', motion: true }), container);

    expect(inst).toBeTruthy();
    const sideEl = inst.sideEl as HTMLDivElement;
    const fzRO = inst.fzRO;
    expect(sideEl).toBeTruthy();
    expect(fzRO).toBeTruthy();

    const closeDispose = vi.fn();
    const fakeClose = { dispose: closeDispose, alive: true };
    inst.closeV = fakeClose;
    inst.closeOn = true;
    (window as any).__apogeeClose = fakeClose;

    const forceSpy = vi.spyOn(inst, 'forceUpdate');
    const navSpy = vi.spyOn(inst, 'navGo').mockImplementation(() => {});
    const palSpy = vi.spyOn(inst, 'openPal').mockImplementation(() => {});
    const kickSpy = vi.spyOn(inst, 'kick').mockImplementation(() => {});

    // Confirm watch subscription and sideEl scroll listener are active before unmount
    forceSpy.mockClear();
    watchLaunch({ id: 'test-pre-unmount', net: new Date(Date.now() + 3600e3).toISOString(), status: 'Go' } as any);
    expect(forceSpy).toHaveBeenCalled();
    unwatchLaunch('test-pre-unmount');

    kickSpy.mockClear();
    sideEl.dispatchEvent(new Event('scroll'));
    expect(kickSpy).toHaveBeenCalledTimes(1);

    // Unmount
    preactRender(null, container);

    // 1. offWW was called: watch changes no longer trigger forceUpdate
    forceSpy.mockClear();
    watchLaunch({ id: 'test-unmount', net: new Date(Date.now() + 3600e3).toISOString(), status: 'Go' } as any);
    unwatchLaunch('test-unmount');
    expect(forceSpy).not.toHaveBeenCalled();

    // 2. Nav and palette handlers were cleared
    go({ tab: 'launches' }, 'Now');
    openSearch('all');
    expect(navSpy).not.toHaveBeenCalled();
    expect(palSpy).not.toHaveBeenCalled();

    // 3. sideEl scroll listener was removed
    kickSpy.mockClear();
    sideEl.dispatchEvent(new Event('scroll'));
    expect(kickSpy).not.toHaveBeenCalled();
    expect(inst.sideEl).toBeNull();

    // 4. fzRO was disconnected
    expect(disconnected).toContain(fzRO);
    expect(inst.fzRO).toBeNull();

    // 5. closeV was disposed and global handle cleared
    expect(closeDispose).toHaveBeenCalledTimes(1);
    expect(inst.closeV).toBeNull();
    expect(inst.closeOn).toBe(false);
    expect((window as any).__apogeeClose).toBeUndefined();
  });

  it('ignores a second tap on homeFlow while homeAsking is set', async () => {
    let resolvePos: ((pos: any) => void) | null = null;
    const getPos = vi.fn((ok: any) => { resolvePos = ok; });
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition: getPos },
    });

    const inst: any = new Logic({ scenario: 'Hours out (confirmed)', motion: true });
    inst.say = vi.fn();

    const p1 = inst.homeFlow();
    expect(inst.homeAsking).toBe(true);
    expect(getPos).toHaveBeenCalledTimes(1);

    // Second tap while request is in flight is ignored
    const p2 = inst.homeFlow();
    expect(p2).toBeUndefined();
    expect(getPos).toHaveBeenCalledTimes(1);

    // Resolve first request -> clears homeAsking, allowing a later tap
    resolvePos!({ coords: { latitude: 25.997, longitude: -97.156 } });
    expect(await p1).toBe('ok');
    expect(inst.homeAsking).toBe(false);

    const p3 = inst.homeFlow();
    expect(getPos).toHaveBeenCalledTimes(2);
    resolvePos!({ coords: { latitude: 25.997, longitude: -97.156 } });
    await p3;
    expect(inst.homeAsking).toBe(false);
  });

  it('gStop resets state.closeOn to false when disposing the close view', async () => {
    let inst: any = null;
    class Host extends Logic {
      constructor(p: any) { super(p); inst = this; }
      render() {
        const v = this.renderVals();
        return h('div', { ref: v.rootRef, 'data-zoom-out-off': v.zoomOutOff, 'data-split': v.splitAsk ? '1' : '0' });
      }
    }

    container = document.createElement('div');
    document.body.appendChild(container);
    preactRender(h(Host, { tab: 'orbit', scenario: 'Hours out (confirmed)', motion: true }), container);

    const closeDispose = vi.fn();
    inst.gv = { zt: 1, zoom: 1 };
    inst.closeV = { dispose: closeDispose, kick: vi.fn(), alive: true };
    inst.closeOn = true;
    inst.setState({ closeOn: true, splitAsk: 'test-id' });
    await Promise.resolve();
    expect(inst.state.closeOn).toBe(true);
    expect(inst.renderVals().zoomOutOff).toBe('false');
    expect(inst.renderVals().splitAsk).toBeNull();

    inst.gStop();
    await Promise.resolve();
    expect(closeDispose).toHaveBeenCalledTimes(1);
    expect(inst.closeV).toBeNull();
    expect(inst.closeOn).toBe(false);
    expect(inst.state.closeOn).toBe(false);
    expect(inst.renderVals().zoomOutOff).toBe('false');   // zooming out never stops at the globe: it goes on to the Moon
    expect(inst.renderVals().splitAsk).not.toBeNull();
  });
});

describe('Finding 28: catch height defaults/range-checks and Starbase part validation', () => {
  afterEach(() => {
    setStack(STACK_DEF);
    setCatch(116.18, 116.18 - CATCH_DEF, 116.18 - SCATCH_DEF);
    vi.restoreAllMocks();
  });

  it('bakes measured Starbase heights as defaults and range-checks setters (booster 30–150 m, catch 30–200 m)', () => {
    // Verify baked defaults match the shipped public/models/starbase.json + starbase.bin
    const meta = JSON.parse(readFileSync(resolve(ROOT, 'public/models/starbase.json'), 'utf8'));
    const binBuf = readFileSync(resolve(ROOT, 'public/models/starbase.bin'));
    const bin = binBuf.buffer.slice(binBuf.byteOffset, binBuf.byteOffset + binBuf.byteLength);
    const armTop = Math.min(meta.armL.max[1], meta.armR.max[1]);
    const band = (e: any, from: number, to: number, r: number) => {
      const Q = new Float32Array(bin, e.off, e.nv * 3);
      let lo = 1e9;
      for (let i = 0; i < Q.length; i += 3) {
        const y = Q[i + 1];
        if (y > from && y < to && Math.hypot(Q[i], Q[i + 2]) > r) lo = Math.min(lo, y);
      }
      return lo;
    };
    const fin = band(meta.booster, meta.booster.max[1] - 4, meta.booster.max[1] + 1, 5.4);
    const flap = band(meta.ship, meta.ship.max[1] * 0.6, meta.ship.max[1] * 0.9, 5.4);

    expect(Math.abs(STACK_DEF - meta.booster.max[1])).toBeLessThan(0.01);
    expect(Math.abs(CATCH_DEF - (armTop - fin))).toBeLessThan(0.01);
    expect(Math.abs(SCATCH_DEF - (armTop - (flap - 0.3)))).toBeLessThan(0.01);
    expect(STACK).toBe(STACK_DEF);
    expect(CATCH).toBe(CATCH_DEF);
    expect(SCATCH).toBe(SCATCH_DEF);

    // V3-sized booster (72 m) and range endpoints 30–150 m accepted
    setStack(72);
    expect(STACK).toBe(72);
    setStack(30);
    expect(STACK).toBe(30);
    setStack(150);
    expect(STACK).toBe(150);

    // Outside 30–150 m or non-finite rejected
    setStack(29.99);
    expect(STACK).toBe(150);
    setStack(150.01);
    expect(STACK).toBe(150);
    setStack(0);
    setStack(NaN);
    setStack(Infinity);
    setStack(null as any);
    expect(STACK).toBe(150);

    // setCatch accepts finite values yielding catch heights in 30–200 m, rejects out-of-range independently
    setCatch(140, 140 - 30, 140 - 110);
    expect(CATCH).toBeCloseTo(30, 6);
    expect(SCATCH).toBeCloseTo(110, 6);
    setCatch(250, 250 - 200, 250 - 95);
    expect(CATCH).toBeCloseTo(200, 6);
    expect(SCATCH).toBeCloseTo(95, 6);

    setCatch(250, 250 - 200.01, 250 - 80);
    expect(CATCH).toBeCloseTo(200, 6); // rejected (> 200 m)
    expect(SCATCH).toBeCloseTo(80, 6); // accepted
    setCatch(100, 100 - 29.99, 100 - 250);
    expect(CATCH).toBeCloseTo(200, 6); // rejected (< 30 m)
    expect(SCATCH).toBeCloseTo(80, 6); // rejected (< 30 m)

    setCatch(NaN, 50, 40);
    setCatch(116.18, null as any, undefined as any);
    expect(CATCH).toBeCloseTo(200, 6);
    expect(SCATCH).toBeCloseTo(80, 6);
  });

  it('validates Starbase parts, skips bad parts without throwing, and leaks zero GL buffers', async () => {
    const pad4 = (x: number) => (x + 3) & ~3;
    // Build a tiny valid binary buffer containing 2 parts (each 3 vertices, 3 indices)
    const nv = 3, ni = 3;
    const partSize = pad4(pad4(nv * 12 + nv * 3) + nv * 4) + ni * 4;
    const raw = new ArrayBuffer(partSize * 2);
    const writePart = (off: number, badIndex = false) => {
      let o = off;
      new Float32Array(raw, o, nv * 3).set([0, 0, 0, 1, 0, 0, 0, 1, 0]); o += nv * 12;
      new Int8Array(raw, o, nv * 3).set([0, 127, 0, 0, 127, 0, 0, 127, 0]); o = pad4(o + nv * 3);
      new Uint16Array(raw, o, nv * 2).set([0, 0, 1, 0, 0, 1]); o = pad4(o + nv * 4);
      new Uint32Array(raw, o, ni).set(badIndex ? [0, 1, 99] : [0, 1, 2]);
    };
    writePart(0, false);
    writePart(partSize, true);

    expect(validPart({ off: 0, nv, ni, min: [0, 0, 0], max: [1, 1, 0] }, raw.byteLength)).toBe(true);
    expect(validPart({ off: -4, nv, ni, min: [0, 0, 0], max: [1, 1, 0] }, raw.byteLength)).toBe(false);
    expect(validPart({ off: 2, nv, ni, min: [0, 0, 0], max: [1, 1, 0] }, raw.byteLength)).toBe(false);
    expect(validPart({ off: 0, nv: 0, ni, min: [0, 0, 0], max: [1, 1, 0] }, raw.byteLength)).toBe(false);
    expect(validPart({ off: raw.byteLength, nv, ni, min: [0, 0, 0], max: [1, 1, 0] }, raw.byteLength)).toBe(false);
    expect(validPart({ off: 0, nv, ni, min: [2, 0, 0], max: [1, 1, 0] }, raw.byteLength)).toBe(false);

    const makeMockGL = (failOnBufferNth = 0) => {
      let nextId = 1, bufCreates = 0;
      const liveBufs = new Set<number>();
      const liveVaos = new Set<number>();
      const liveTex = new Set<number>();
      const liveProg = new Set<number>();
      const liveShaders = new Set<number>();
      const gl: any = {
        VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3, LINK_STATUS: 4, ACTIVE_UNIFORMS: 5,
        ARRAY_BUFFER: 6, ELEMENT_ARRAY_BUFFER: 7, STATIC_DRAW: 8, FLOAT: 9, BYTE: 10, UNSIGNED_SHORT: 11,
        TEXTURE15: 12, TEXTURE_2D: 13, RGB: 14, UNSIGNED_BYTE: 15, TEXTURE_MIN_FILTER: 16, LINEAR_MIPMAP_LINEAR: 17,
        createShader: () => { const id = nextId++; liveShaders.add(id); return id; },
        shaderSource: () => {},
        compileShader: () => {},
        getShaderParameter: () => true,
        deleteShader: (id: number) => { liveShaders.delete(id); },
        createProgram: () => { const id = nextId++; liveProg.add(id); return id; },
        attachShader: () => {},
        linkProgram: () => {},
        getProgramParameter: (_p: any, k: number) => (k === 5 ? 0 : true),
        deleteProgram: (id: number) => { liveProg.delete(id); },
        getAttribLocation: () => 0,
        createVertexArray: () => { const id = nextId++; liveVaos.add(id); return id; },
        bindVertexArray: () => {},
        deleteVertexArray: (id: number) => { liveVaos.delete(id); },
        createBuffer: () => { bufCreates++; const id = nextId++; liveBufs.add(id); return id; },
        bindBuffer: () => {},
        bufferData: () => { if (failOnBufferNth && bufCreates === failOnBufferNth) throw new Error('gl oom'); },
        deleteBuffer: (id: number) => { liveBufs.delete(id); },
        enableVertexAttribArray: () => {},
        vertexAttribPointer: () => {},
        createTexture: () => { const id = nextId++; liveTex.add(id); return id; },
        activeTexture: () => {},
        bindTexture: () => {},
        texImage2D: () => {},
        generateMipmap: () => {},
        texParameteri: () => {},
        deleteTexture: (id: number) => { liveTex.delete(id); },
      };
      return { gl, liveBufs, liveVaos, liveTex, liveProg, liveShaders };
    };

    const origImage = globalThis.Image;
    class FakeImage {
      decoding = '';
      onload: (() => void) | null = null;
      onerror: ((e: any) => void) | null = null;
      set src(_v: string) { queueMicrotask(() => this.onload && this.onload()); }
    }
    globalThis.Image = FakeImage as any;

    try {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      // Case 1: valid part + out-of-bounds part + bad-index part + missing-arm parts
      const meta1 = {
        tower: { off: 0, nv, ni, min: [0, 0, 0], max: [1, 1, 0] },
        badBounds: { off: raw.byteLength - 4, nv: 100, ni: 30, min: [0, 0, 0], max: [1, 1, 0] },
        badIndex: { off: partSize, nv, ni, min: [0, 0, 0], max: [1, 1, 0] },
      };
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any) => {
        if (String(url).endsWith('starbase.json')) return new Response(JSON.stringify(meta1), { status: 200 });
        return new Response(raw.slice(0), { status: 200 });
      });

      const m1 = makeMockGL();
      const sb1 = new Starbase(m1.gl);
      await sb1.load('models/');
      expect(sb1.ready).toBe(true);
      expect(Object.keys(sb1.parts)).toEqual(['tower']);
      // 4 buffers for tower + 4 buffers for apron = 8; 2 VAOs (tower + apron); 0 shaders kept
      expect(m1.liveBufs.size).toBe(8);
      expect(m1.liveVaos.size).toBe(2);
      expect(m1.liveShaders.size).toBe(0);
      sb1.dispose();
      expect(m1.liveBufs.size).toBe(0);
      expect(m1.liveVaos.size).toBe(0);
      expect(m1.liveTex.size).toBe(0);
      expect(m1.liveProg.size).toBe(0);

      // Case 2: mid-upload GL failure on second valid part cleans up its partial buffers/VAO and keeps first part
      writePart(partSize, false);
      const meta2 = {
        tower: { off: 0, nv, ni, min: [0, 0, 0], max: [1, 1, 0] },
        mount: { off: partSize, nv, ni, min: [0, 0, 0], max: [1, 1, 0] },
      };
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any) => {
        if (String(url).endsWith('starbase.json')) return new Response(JSON.stringify(meta2), { status: 200 });
        return new Response(raw.slice(0), { status: 200 });
      });

      // Tower uses buffers 1..4; mount fails on buffer 6 (its 2nd buffer)
      const m2 = makeMockGL(6);
      const sb2 = new Starbase(m2.gl);
      await sb2.load('models/');
      expect(sb2.ready).toBe(true);
      expect(Object.keys(sb2.parts)).toEqual(['tower']);
      // Partial buffers (5, 6) and VAO for mount were deleted -> only tower (4) + apron (4) remain
      expect(m2.liveBufs.size).toBe(8);
      expect(m2.liveVaos.size).toBe(2);
      expect(warnSpy).toHaveBeenCalled();
      sb2.dispose();
      expect(m2.liveBufs.size).toBe(0);
      expect(m2.liveVaos.size).toBe(0);
    } finally {
      globalThis.Image = origImage;
    }
  });
});
