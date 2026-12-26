// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

function makeParam(initial = 0) {
  return {
    value: initial,
    setValueAtTime(v: number) { this.value = v; },
    linearRampToValueAtTime(v: number) { this.value = v; },
    exponentialRampToValueAtTime(v: number) { this.value = v; },
    setTargetAtTime(v: number) { this.value = v; },
    setValueCurveAtTime() {},
    cancelScheduledValues() {},
  };
}

class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  state: 'running' | 'suspended' | 'closed' = 'running';
  currentTime = 0;
  sampleRate = 48000;
  destination = {};
  resumeCalls = 0;
  suspendCalls = 0;
  oscStarts: { f: number; at: number }[] = [];
  bufStarts: { at: number; off: number; loop: boolean; stopped: boolean; stopAt?: number; triggerEnded: () => void }[] = [];

  constructor() { FakeAudioContext.instances.push(this); }
  resume() { this.resumeCalls++; this.state = 'running'; return Promise.resolve(); }
  suspend() { this.suspendCalls++; this.state = 'suspended'; return Promise.resolve(); }
  close() { this.state = 'closed'; return Promise.resolve(); }
  createDynamicsCompressor() { return { threshold: makeParam(), knee: makeParam(), ratio: makeParam(), attack: makeParam(), release: makeParam(), connect() {} }; }
  createGain() { return { gain: makeParam(1), channelCount: 2, channelCountMode: 'max', channelInterpretation: 'speakers', connect() {}, disconnect() {} }; }
  createBiquadFilter() { return { type: 'lowpass', frequency: makeParam(1000), Q: makeParam(1), connect() {}, disconnect() {} }; }
  createDelay() { return { delayTime: makeParam(0), connect() {}, disconnect() {} }; }
  createStereoPanner() { return { pan: makeParam(0), connect() {}, disconnect() {} }; }
  createBuffer(ch: number, len: number, sr: number) {
    const data = new Float32Array(len);
    return { numberOfChannels: ch, length: len, sampleRate: sr, duration: len / sr, getChannelData: () => data } as unknown as AudioBuffer;
  }
  createOscillator() {
    const freq = makeParam(440);
    const osc = {
      type: 'sine',
      frequency: freq,
      onended: null as (() => void) | null,
      connect() {},
      disconnect() {},
      start: (at = 0) => { this.oscStarts.push({ f: freq.value, at }); },
      stop: () => {},
    };
    return osc;
  }
  createBufferSource() {
    const listeners: (() => void)[] = [];
    const rec = {
      at: 0, off: 0, loop: false, stopped: false, stopAt: undefined as number | undefined,
      triggerEnded: () => {
        if (src.onended) src.onended();
        listeners.forEach(fn => fn());
      },
    };
    const src = {
      buffer: null as AudioBuffer | null,
      loop: false,
      playbackRate: makeParam(1),
      onended: null as (() => void) | null,
      connect() {},
      disconnect() {},
      addEventListener(ev: string, fn: () => void) { if (ev === 'ended') listeners.push(fn); },
      start: (at = 0, off = 0) => { rec.at = at; rec.off = off; rec.loop = src.loop; this.bufStarts.push(rec); },
      stop: (when?: number) => { rec.stopped = true; rec.stopAt = when; },
    };
    return src;
  }
  decodeAudioData(_data: ArrayBuffer, ok: (b: AudioBuffer) => void) {
    ok({ duration: 46, length: 46 * 48000, sampleRate: 48000, numberOfChannels: 2 } as unknown as AudioBuffer);
  }
}

let uninstallSound: (() => void) | null = null;
const origConn = Object.getOwnPropertyDescriptor(navigator, 'connection');
const origCores = Object.getOwnPropertyDescriptor(navigator, 'hardwareConcurrency');
const origMem = Object.getOwnPropertyDescriptor(navigator, 'deviceMemory');

function setConnection(val: unknown) {
  Object.defineProperty(navigator, 'connection', { configurable: true, value: val });
}
function setHardware(cores: number, mem: number) {
  Object.defineProperty(navigator, 'hardwareConcurrency', { configurable: true, value: cores });
  Object.defineProperty(navigator, 'deviceMemory', { configurable: true, value: mem });
}

describe('sound engine, cues, and sand (#48 G4)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.parse('2026-12-20T20:00:00Z'));
    vi.resetModules();
    localStorage.clear();
    FakeAudioContext.instances = [];
    (window as any).AudioContext = FakeAudioContext;
    (globalThis as any).AudioContext = FakeAudioContext;
    setConnection(undefined);
    setHardware(8, 8);
    uninstallSound = null;
  });

  afterEach(() => {
    if (uninstallSound) { uninstallSound(); uninstallSound = null; }
    vi.useRealTimers();
    vi.restoreAllMocks();
    if (origConn) Object.defineProperty(navigator, 'connection', origConn);
    else delete (navigator as any).connection;
    if (origCores) Object.defineProperty(navigator, 'hardwareConcurrency', origCores);
    if (origMem) Object.defineProperty(navigator, 'deviceMemory', origMem);
  });

  it('has two choices, on and how loud; what an older version saved is taken over, and someone who had silenced everything stays in quiet', async () => {
    const load = async (saved: unknown) => { vi.resetModules(); localStorage.setItem('apogee.sound', JSON.stringify(saved)); return (await import('../src/sound/engine')).settings(); };
    expect((await import('../src/sound/engine')).settings()).toEqual({ on: true, level: 1 });
    expect(await load({ on: true, level: 2, ui: true, events: false, launch: false, launchMode: 'seq', hover: 'off', mono: true, haptics: false })).toEqual({ on: true, level: 2 });
    expect(await load({ on: true, level: 0, ui: false, events: false })).toEqual({ on: false, level: 0 });
    expect(await load({ on: false, level: 7 })).toEqual({ on: false, level: 1 });
  });

  it('Finding 6: a scrubbed launch (via scrubOf) stops Listen to Launch, as do done, missing, or >2h jump', async () => {
    const t0 = Date.parse('2026-12-20T21:00:00Z');
    vi.setSystemTime(t0 - 15e3);
    const launch = { id: 'f16', name: 'Starship | Flight 16', net: new Date(t0).toISOString(), prec: 'MIN', status: 'Go', tz: 'America/Chicago', updates: [], rocket: 'Starship', mission: 'Flight 16', site: 'Starbase', lat: 26, lon: -97 };
    let launchesPayload = { at: '2026-12-20T20:55:00Z', source: 'll2', launches: [launch], recent: [] };
    let historyPayload: Record<string, any> = { f16: { first: launch.net, lastSeen: '2026-12-20T20:55:00Z', seen: [['2026-12-20T20:47:00Z', launch.net, 'MIN', 'Go']] } };

    (globalThis as any).fetch = vi.fn(async (u: string) => {
      if (/history/.test(u)) return { ok: true, status: 200, json: async () => historyPayload };
      if (/cal\//.test(u)) return { ok: true, status: 200, json: async () => ({ feeds: [] }) };
      if (/launches\.json/.test(u)) return { ok: true, status: 200, json: async () => launchesPayload };
      return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) };
    });

    const launches = await import('../src/sky/launches');
    await launches.loadLaunches();
    const eng = await import('../src/sound/engine');
    eng.setSettings({ on: true });

    const look = () => {
      const x = launches.launchById('f16');
      return x ? { t0: Date.parse(x.net), status: x.status, scrub: !!launches.scrubOf(x) } : null;
    };
    expect(eng.listenStart('f16', look)).toBe(true);
    expect(eng.listening()?.id).toBe('f16');

    // Launch scrubs to tomorrow (raw LL2 status is 'TBC', NOT containing 'scrub')
    const tomorrow = new Date(t0 + 24 * 3600e3).toISOString();
    launchesPayload = { at: '2026-12-20T20:59:50Z', source: 'll2', launches: [{ ...launch, net: tomorrow, status: 'TBC' }], recent: [] };
    historyPayload = {
      f16: {
        first: launch.net,
        lastSeen: '2026-12-20T20:59:50Z',
        seen: [
          ['2026-12-20T20:47:00Z', launch.net, 'MIN', 'Go'],
          ['2026-12-20T20:59:50Z', tomorrow, 'MIN', 'TBC'],
        ],
      },
    };
    await launches.reload();
    expect(eng.listening()).toBeNull();

    // Done status stops Listen
    let state: { t0: number; status: string | null; scrub?: boolean } | null = { t0, status: 'Go' };
    expect(eng.listenStart('f17', () => state)).toBe(true);
    state = { t0, status: 'Success' };
    vi.advanceTimersByTime(500);
    expect(eng.listening()).toBeNull();

    // Missing launch stops Listen
    state = { t0, status: 'Go' };
    expect(eng.listenStart('f18', () => state)).toBe(true);
    state = null;
    vi.advanceTimersByTime(500);
    expect(eng.listening()).toBeNull();

    // Re-time > 2 h stops Listen (even without scrub flag)
    state = { t0, status: 'Go' };
    expect(eng.listenStart('f19', () => state)).toBe(true);
    state = { t0: t0 + 3 * 3600e3, status: 'Go' };
    vi.advanceTimersByTime(500);
    expect(eng.listening()).toBeNull();
  });

  it('Finding 17 & 21: context sleeps after arming, downloads and wakes at T-10m, evicts buffer on stop', async () => {
    const t0 = Date.parse('2026-12-20T21:00:00Z');
    vi.setSystemTime(t0 - 30 * 60e3); // T-30 min
    const audioFetches: string[] = [];
    (globalThis as any).fetch = vi.fn(async (u: string) => {
      audioFetches.push(String(u));
      return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(16) };
    });

    const eng = await import('../src/sound/engine');
    uninstallSound = eng.installSound();
    eng.setSettings({ on: true });

    const look = () => ({ t0, status: 'Go', scrub: false });
    expect(eng.listenStart('f16', look)).toBe(true);
    const ctx = FakeAudioContext.instances[0];
    expect(ctx).toBeDefined();

    // Not unmetered -> no download at T-30 min
    expect(audioFetches.length).toBe(0);

    // Context sleeps 2.5 s after arming
    await vi.advanceTimersByTimeAsync(2500);
    expect(ctx.state).toBe('suspended');
    expect(ctx.suspendCalls).toBe(1);

    // Advance to T-10 min -> downloads launch/score.mp3, wakes context, and starts 500 ms tick
    const resumesBefore = ctx.resumeCalls;
    await vi.advanceTimersByTimeAsync(20 * 60e3 - 2500);
    expect(audioFetches.length).toBe(1);
    expect(audioFetches[0]).toMatch(/launch\/score\.mp3$/);
    expect(ctx.state).toBe('running');
    expect(ctx.resumeCalls).toBeGreaterThan(resumesBefore);
    expect((window as any).__apogeeSound.buffers()).toContain('launch/score.mp3');

    // Advance to T-12.5 s -> playback starts
    await vi.advanceTimersByTimeAsync(10 * 60e3 - 12500);
    expect(eng.listening()?.playing).toBe(true);
    expect(ctx.bufStarts.length).toBe(1);

    // Playback ends -> Listen stops, buffer evicted, and context sleeps 2.5 s later
    ctx.bufStarts[0].triggerEnded();
    expect(eng.listening()).toBeNull();
    expect((window as any).__apogeeSound.buffers()).toEqual([]);
    await vi.advanceTimersByTimeAsync(2500);
    expect(ctx.state).toBe('suspended');
  });

  it('Finding 21: a failed download tries at most 3 times with backoff, and saveData skips automatic downloads', async () => {
    const t0 = Date.parse('2026-12-20T21:00:00Z');
    vi.setSystemTime(t0 - 60e3);
    let failCount = 0;
    (globalThis as any).fetch = vi.fn(async () => {
      failCount++;
      return { ok: false, status: 503, arrayBuffer: async () => new ArrayBuffer(0) };
    });

    const eng = await import('../src/sound/engine');
    eng.setSettings({ on: true });
    expect(eng.listenStart('f16', () => ({ t0, status: 'Go', scrub: false }))).toBe(true);

    // Walk across the entire T-60s to T+35s window (where the old 500ms tick did ~90 fetches)
    for (let i = 0; i < 190; i++) {
      await vi.advanceTimersByTimeAsync(500);
    }
    expect(failCount).toBe(3);

    // saveData skips automatic ignition downloads (liftoffHero & replayIgnition)
    setConnection({ saveData: true, type: 'cellular' });
    const before = failCount;
    eng.liftoffHero(Date.now());
    eng.replayIgnition(0);
    await vi.advanceTimersByTimeAsync(100);
    expect(failCount).toBe(before);
  });

  it('Finding 12: second attempt next day cues again, hero switch still cues scrub, T-10 fires across missed window, holds cue per episode', async () => {
    const day1 = Date.parse('2026-12-20T21:00:00Z');
    const day2 = Date.parse('2026-12-21T21:00:00Z');
    vi.setSystemTime(day1 - 3600e3);

    const eng = await import('../src/sound/engine');
    uninstallSound = eng.installSound();
    eng.setSettings({ on: true });
    // Unlock audio context via a real tap so uiSound/sting actually play oscillators
    window.dispatchEvent(new PointerEvent('pointerdown', { button: 0 }));
    const ctx = FakeAudioContext.instances[0];
    ctx.oscStarts = [];

    const { cues } = await import('../src/sound/cues.js');
    const mk = (hero: any) => ({ sheetOpen: false, moreOpen: false, sndOpen: false, helpOpen: false, ambientOn: false, watchN: 0, osel: 'iss', tab: 'now', ld: null, sndHero: hero });

    // Day 1: conf -> go -> T-10 (jump from 620s straight to 540s, missing 590-600!) -> hold #1 -> go -> hold #2 -> scrub
    const h0 = { id: 'll:f16', status: 'conf', rem: 4000, t0: day1, live: false, sky: false, up: false, watched: false, next: true };
    const hGo = { ...h0, status: 'go', rem: 620 };
    cues(mk(h0), mk(hGo));
    expect(ctx.oscStarts.length).toBeGreaterThan(0); // 'go' fired

    // T-10 crossed across gap (620 -> 540)
    const afterGo = ctx.oscStarts.length;
    const hT10 = { ...hGo, rem: 540 };
    cues(mk(hGo), mk(hT10));
    expect(ctx.oscStarts.length).toBeGreaterThan(afterGo); // 'spool' fired

    // Does not repeat T-10 on next tick
    const afterT10 = ctx.oscStarts.length;
    cues(mk(hT10), mk({ ...hT10, rem: 539 }));
    expect(ctx.oscStarts.length).toBe(afterT10);

    // Hold episode 1 -> Go -> Hold episode 2 (same t0, second episode cues again!)
    vi.advanceTimersByTime(100);
    const hHold1 = { ...hT10, status: 'hold', rem: 500 };
    cues(mk({ ...hT10, rem: 539 }), mk(hHold1));
    const afterHold1 = ctx.oscStarts.length;
    expect(afterHold1).toBeGreaterThan(afterT10);

    const hResume = { ...hHold1, status: 'go', rem: 490 };
    cues(mk(hHold1), mk(hResume));
    const afterResume = ctx.oscStarts.length;

    vi.advanceTimersByTime(100);
    const hHold2 = { ...hResume, status: 'hold', rem: 480 };
    cues(mk(hResume), mk(hHold2));
    expect(ctx.oscStarts.length).toBeGreaterThan(afterResume);

    // Day 1 scrub
    vi.advanceTimersByTime(100);
    const beforeScrub = ctx.oscStarts.length;
    const hScrub1 = { ...hHold2, status: 'scrub', rem: 86400, t0: day2, scrubWas: day1, scrubAt: day1 - 400e3 };
    cues(mk(hHold2), mk(hScrub1));
    expect(ctx.oscStarts.length).toBeGreaterThan(beforeScrub);

    // Day 2: second attempt cues Go, T-10, and Liftoff all over again!
    vi.setSystemTime(day2 - 620e3);
    const beforeDay2Go = ctx.oscStarts.length;
    const hDay2Go = { ...hScrub1, status: 'go', rem: 620, t0: day2, scrubWas: null, scrubAt: null };
    cues(mk(hScrub1), mk(hDay2Go));
    expect(ctx.oscStarts.length).toBeGreaterThan(beforeDay2Go);

    const beforeDay2T10 = ctx.oscStarts.length;
    const hDay2T10 = { ...hDay2Go, rem: 580 };
    cues(mk(hDay2Go), mk(hDay2T10));
    expect(ctx.oscStarts.length).toBeGreaterThan(beforeDay2T10);

    const beforeDay2Lift = ctx.oscStarts.length;
    const hDay2Lift = { ...hDay2T10, status: 'live', live: true, rem: -1 };
    cues(mk(hDay2T10), mk(hDay2Lift));
    expect(ctx.oscStarts.length).toBeGreaterThan(beforeDay2Lift);

    // Hero switch when launch A scrubs and launch B becomes hero: A's scrub still cues!
    vi.setSystemTime(day2 + 1200e3);
    const tA = day2 + 1800e3, tB = day2 + 3600e3;
    const lA = { id: 'la', name: 'A | M', net: new Date(tA + 24 * 3600e3).toISOString(), prec: 'MIN', status: 'TBC', tz: 'UTC', updates: [], rocket: 'R', mission: 'M', site: 'S', lat: 0, lon: 0 };
    const lB = { id: 'lb', name: 'B | M', net: new Date(tB).toISOString(), prec: 'MIN', status: 'Go', tz: 'UTC', updates: [], rocket: 'R', mission: 'M', site: 'S', lat: 0, lon: 0 };
    (globalThis as any).fetch = vi.fn(async (u: string) => ({
      ok: true, status: 200,
      json: async () => (/history/.test(u)
        ? { la: { first: new Date(tA).toISOString(), lastSeen: new Date(day2 + 1200e3).toISOString(), seen: [[new Date(tA - 3600e3).toISOString(), new Date(tA).toISOString(), 'MIN', 'Go'], [new Date(day2 + 1200e3).toISOString(), lA.net, 'MIN', 'TBC']] } }
        : /cal\//.test(u) ? { feeds: [] } : { at: new Date(day2 + 1200e3).toISOString(), source: 'll2', launches: [lB, lA], recent: [] }),
    }));
    const launches = await import('../src/sky/launches');
    await launches.loadLaunches();
    vi.advanceTimersByTime(100);
    const beforeSwitch = ctx.oscStarts.length;
    const prevHeroA = { id: 'll:la', status: 'go', rem: 600, t0: tA, live: false, sky: false, up: false, watched: false, next: true };
    const nextHeroB = { id: 'll:lb', status: 'go', rem: 2400, t0: tB, live: false, sky: false, up: false, watched: false, next: true };
    cues(mk(prevHeroA), mk(nextHeroB));
    expect(ctx.oscStarts.length).toBeGreaterThan(beforeSwitch);
  });

  it('Finding 22: sound off means no context resume on tap; turning sound off suspends context and stops sand; off is off for the hand too', async () => {
    const vib = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: vib });

    const eng = await import('../src/sound/engine');
    const sand = await import('../src/sound/sand');
    eng.setSettings({ on: false });
    uninstallSound = eng.installSound();

    // Tapping with master sound off neither creates nor resumes an AudioContext
    window.dispatchEvent(new PointerEvent('pointerdown', { button: 0 }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(FakeAudioContext.instances.length).toBe(0);

    // one switch for both: with sound off nothing taps in the hand either
    eng.uiSound('confirm');
    expect(vib).not.toHaveBeenCalled();

    // Turn sound on, unlock via tap, start sand performance
    eng.setSettings({ on: true });
    window.dispatchEvent(new PointerEvent('pointerdown', { button: 0 }));
    const ctx = FakeAudioContext.instances[0];
    expect(ctx.state).toBe('running');
    sand.globeSand({ kind: 1, t0: performance.now(), spread: .6, dur: 2.0 });
    const startsWhileRunning = ctx.bufStarts.length;
    expect(startsWhileRunning).toBeGreaterThan(0);

    // Turn sound off: immediately suspends context and stops sand performance
    eng.setSettings({ on: false });
    expect(ctx.state).toBe('suspended');
    expect(ctx.bufStarts.some(s => s.stopped)).toBe(true);

    // Further taps while sound is off do NOT resume the suspended context
    const resumesBefore = ctx.resumeCalls;
    window.dispatchEvent(new PointerEvent('pointerdown', { button: 0 }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
    expect(ctx.resumeCalls).toBe(resumesBefore);
    expect(ctx.state).toBe('suspended');
  });

  it('Finding 26: sand skips missed slices instead of scheduling in the past, caps gust voices at 2, and uses lowPower()', async () => {
    const eng = await import('../src/sound/engine');
    const sand = await import('../src/sound/sand');
    uninstallSound = eng.installSound();
    eng.setSettings({ on: true });
    window.dispatchEvent(new PointerEvent('pointerdown', { button: 0 }));
    const ctx = FakeAudioContext.instances[0];

    sand.globeSand({ kind: 1, t0: performance.now(), spread: .5, dur: 2.5 }, false);

    // Simulate a 1.5 s jank stall where AudioContext.currentTime jumps far ahead
    ctx.bufStarts = [];
    ctx.currentTime = 1.5;
    vi.advanceTimersByTime(25);
    expect(ctx.bufStarts.length).toBeGreaterThan(0);
    for (const s of ctx.bufStarts) {
      expect(s.at).toBeGreaterThanOrEqual(1.5);
    }

    // Rapid re-picks cap active gust voices at 2
    ctx.bufStarts = [];
    for (let i = 0; i < 6; i++) sand.globeSandSteer();
    const gustLoops = ctx.bufStarts.filter(s => s.loop);
    expect(gustLoops.length).toBe(2);

    // lowPower() detects low memory / saveData even on 8-core phones
    setHardware(8, 8);
    setConnection({ saveData: false });
    expect(sand.lowPower()).toBe(false);
    setHardware(8, 4);
    expect(sand.lowPower()).toBe(true);
    setHardware(8, 8);
    setConnection({ saveData: true });
    expect(sand.lowPower()).toBe(true);

    sand.globeSandStop();
  });

  it('Finding 35: old source ending after a re-time leaves the new source playing', async () => {
    let t0 = Date.parse('2026-12-20T21:00:00Z');
    vi.setSystemTime(t0 - 13000); // T-13s -> downloads immediately, playback starts at T-12.5s tick
    (globalThis as any).fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => new ArrayBuffer(16),
    }));

    const eng = await import('../src/sound/engine');
    eng.setSettings({ on: true });
    expect(eng.listenStart('f16', () => ({ t0, status: 'Go', scrub: false }))).toBe(true);
    await vi.advanceTimersByTimeAsync(500);

    const ctx = FakeAudioContext.instances[0];
    expect(ctx.bufStarts).toHaveLength(1);
    expect(eng.listening()?.playing).toBe(true);

    // Re-time T-0 by -5 s while playing -> stops old source (bufStarts[0]) and starts new source (bufStarts[1])
    t0 -= 5000;
    await vi.advanceTimersByTimeAsync(500);
    expect(ctx.bufStarts[0].stopped).toBe(true);
    expect(ctx.bufStarts).toHaveLength(2);
    expect(eng.listening()?.playing).toBe(true);

    // Async 'ended' fires on the OLD source -> must be ignored so the NEW source keeps playing
    ctx.bufStarts[0].triggerEnded();
    expect(eng.listening()?.playing).toBe(true);
    expect(ctx.bufStarts[1].stopped).toBe(false);

    // When the NEW source actually ends -> Listen stops cleanly
    ctx.bufStarts[1].triggerEnded();
    expect(eng.listening()).toBeNull();
  });

  it('Listen after reschedule: arms and plays for an already-recycled launch, stops on a new recycle/scrub, and behaves as before when unmoved', async () => {
    const origT0 = Date.parse('2026-12-20T21:00:00Z');
    const recycledT0 = origT0 + 3 * 3600e3; // 2026-12-21T00:00:00Z (+3 h)
    const nextDayT0 = origT0 + 24 * 3600e3; // 2026-12-21T21:00:00Z (+24 h)
    const baseLaunch = {
      id: 'f16', name: 'Starship | Flight 16', prec: 'MIN', status: 'Go', tz: 'America/Chicago',
      updates: [], rocket: 'Starship', mission: 'Flight 16', site: 'Starbase', lat: 26, lon: -97,
    };

    const makeHarness = async (initialNet: number, initialSeen: any[], startNow: number) => {
      vi.resetModules();
      FakeAudioContext.instances = [];
      vi.setSystemTime(startNow);
      let launchesPayload = {
        at: new Date(startNow).toISOString(),
        source: 'll2',
        launches: [{ ...baseLaunch, net: new Date(initialNet).toISOString() }],
        recent: [],
      };
      let historyPayload: Record<string, any> = {
        f16: { first: new Date(origT0).toISOString(), lastSeen: new Date(startNow).toISOString(), seen: initialSeen },
      };
      (globalThis as any).fetch = vi.fn(async (u: string) => {
        if (/history/.test(u)) return { ok: true, status: 200, json: async () => historyPayload };
        if (/cal\//.test(u)) return { ok: true, status: 200, json: async () => ({ feeds: [] }) };
        if (/launches\.json/.test(u)) return { ok: true, status: 200, json: async () => launchesPayload };
        return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(16) };
      });
      const launches = await import('../src/sky/launches');
      await launches.loadLaunches();
      const eng = await import('../src/sound/engine');
      eng.setSettings({ on: true });
      const look = () => {
        const x = launches.launchById('f16');
        return x ? { t0: Date.parse(x.net), status: x.status, scrub: !!launches.scrubOf(x) } : null;
      };
      const update = async (net: number, status: string, seen: any[], atMs: number) => {
        launchesPayload = {
          at: new Date(atMs).toISOString(),
          source: 'll2',
          launches: [{ ...baseLaunch, net: new Date(net).toISOString(), status }],
          recent: [],
        };
        historyPayload = {
          f16: { first: new Date(origT0).toISOString(), lastSeen: new Date(atMs).toISOString(), seen },
        };
        await launches.reload();
      };
      return { launches, eng, look, update };
    };

    // 1. Recycled by 3 h, then Listen is pressed -> arms and starts playback at the new time
    {
      const recycledSeen = [
        ['2026-12-20T20:40:00Z', new Date(origT0).toISOString(), 'MIN', 'Go'],
        ['2026-12-20T20:55:00Z', new Date(recycledT0).toISOString(), 'MIN', 'Go'],
      ];
      const startNow = recycledT0 - 20 * 60e3; // T-20m before new time (still within 18 h of 20:55 recycle)
      const { launches, eng, look } = await makeHarness(recycledT0, recycledSeen, startNow);
      expect(launches.scrubOf(launches.launchById('f16')!)?.kind).toBe('recycle');
      expect(eng.listenStart('f16', look)).toBe(true);
      expect(eng.listening()).toMatchObject({ id: 'f16', t0: recycledT0, playing: false });

      // Advance to T-12.5s before recycledT0 -> downloads at T-10m and starts at the new time
      await vi.advanceTimersByTimeAsync(20 * 60e3 - 12500);
      expect(eng.listening()?.playing).toBe(true);
      const ctx = FakeAudioContext.instances[0];
      expect(ctx.bufStarts).toHaveLength(1);
      ctx.bufStarts[0].triggerEnded();
      expect(eng.listening()).toBeNull();
    }

    // 2. Armed on unmoved launch, then recycled by 2 h (within MAX_RETIME_MS) -> stops because scrubOf() found a new recycle
    {
      const startNow = origT0 - 15 * 60e3;
      const twoHrT0 = origT0 + 2 * 3600e3;
      const { launches, eng, look, update } = await makeHarness(
        origT0,
        [['2026-12-20T20:40:00Z', new Date(origT0).toISOString(), 'MIN', 'Go']],
        startNow,
      );
      expect(launches.scrubOf(launches.launchById('f16')!)).toBeNull();
      expect(eng.listenStart('f16', look)).toBe(true);
      expect(eng.listening()?.id).toBe('f16');

      const recycleAt = origT0 - 5 * 60e3;
      vi.setSystemTime(recycleAt);
      await update(twoHrT0, 'Go', [
        ['2026-12-20T20:40:00Z', new Date(origT0).toISOString(), 'MIN', 'Go'],
        [new Date(recycleAt).toISOString(), new Date(twoHrT0).toISOString(), 'MIN', 'Go'],
      ], recycleAt);
      expect(eng.listening()).toBeNull();
    }

    // 3. Recycled by 3 h, armed, then scrubbed again to the next day -> stops (and a second 2 h recycle within MAX_RETIME_MS also stops)
    {
      const recycledSeen = [
        ['2026-12-20T20:40:00Z', new Date(origT0).toISOString(), 'MIN', 'Go'],
        ['2026-12-20T20:55:00Z', new Date(recycledT0).toISOString(), 'MIN', 'Go'],
      ];
      const startNow = recycledT0 - 15 * 60e3;
      const { eng, look, update } = await makeHarness(recycledT0, recycledSeen, startNow);
      expect(eng.listenStart('f16', look)).toBe(true);
      expect(eng.listening()?.id).toBe('f16');

      const scrubAt = recycledT0 - 5 * 60e3;
      await vi.advanceTimersByTimeAsync(scrubAt - startNow);
      await update(nextDayT0, 'TBC', [
        ...recycledSeen,
        [new Date(scrubAt).toISOString(), new Date(nextDayT0).toISOString(), 'MIN', 'TBC'],
      ], scrubAt);
      expect(eng.listening()).toBeNull();
    }

    // 4. Armed on a launch that was never moved: small move re-times, Hold pauses, Go resumes and plays; invalid/done/past-end refused
    {
      const startNow = origT0 - 15 * 60e3;
      const shiftedT0 = origT0 + 5 * 60e3;
      const { eng, look, update } = await makeHarness(
        origT0,
        [['2026-12-20T20:40:00Z', new Date(origT0).toISOString(), 'MIN', 'Go']],
        startNow,
      );
      expect(eng.listenStart('bad-t0', () => ({ t0: NaN, status: 'Go' }))).toBe(false);
      expect(eng.listenStart('done-l', () => ({ t0: origT0, status: 'Success' }))).toBe(false);
      expect(eng.listenStart('over-l', () => ({ t0: startNow - 60e3, status: 'Go' }))).toBe(false);

      expect(eng.listenStart('f16', look)).toBe(true);
      expect(eng.listening()).toMatchObject({ id: 'f16', t0: origT0, playing: false });

      // Small +5 min move re-times Listen without stopping
      const moveAt = origT0 - 12 * 60e3;
      await vi.advanceTimersByTimeAsync(moveAt - startNow);
      await update(shiftedT0, 'Go', [
        ['2026-12-20T20:40:00Z', new Date(origT0).toISOString(), 'MIN', 'Go'],
        [new Date(moveAt).toISOString(), new Date(shiftedT0).toISOString(), 'MIN', 'Go'],
      ], moveAt);
      expect(eng.listening()).toMatchObject({ id: 'f16', t0: shiftedT0, playing: false });

      // Advance past T-10m wake to T-5m, enter Hold (pauses), then resume Go at T-1m and play at T-12.5s
      const holdAt = shiftedT0 - 5 * 60e3;
      await vi.advanceTimersByTimeAsync(holdAt - moveAt);
      await update(shiftedT0, 'Hold', [
        ['2026-12-20T20:40:00Z', new Date(origT0).toISOString(), 'MIN', 'Go'],
        [new Date(moveAt).toISOString(), new Date(shiftedT0).toISOString(), 'MIN', 'Go'],
        [new Date(holdAt).toISOString(), new Date(shiftedT0).toISOString(), 'MIN', 'Hold'],
      ], holdAt);
      expect(eng.listening()).toMatchObject({ id: 'f16', playing: false });

      const resumeAt = shiftedT0 - 60e3;
      await vi.advanceTimersByTimeAsync(resumeAt - holdAt);
      await update(shiftedT0, 'Go', [
        ['2026-12-20T20:40:00Z', new Date(origT0).toISOString(), 'MIN', 'Go'],
        [new Date(moveAt).toISOString(), new Date(shiftedT0).toISOString(), 'MIN', 'Go'],
        [new Date(holdAt).toISOString(), new Date(shiftedT0).toISOString(), 'MIN', 'Hold'],
        [new Date(resumeAt).toISOString(), new Date(shiftedT0).toISOString(), 'MIN', 'Go'],
      ], resumeAt);
      await vi.advanceTimersByTimeAsync(60e3 - 12500);
      expect(eng.listening()?.playing).toBe(true);
      eng.listenStop();
    }

    // 5. Recycled by 3 h, armed, then history gets a row for the same new time noticed 15 min earlier -> still armed
    {
      const recycledSeen = [
        ['2026-12-20T20:20:00Z', new Date(origT0).toISOString(), 'MIN', 'Go'],
        ['2026-12-20T20:55:00Z', new Date(recycledT0).toISOString(), 'MIN', 'Go'],
      ];
      const startNow = origT0 + 5 * 60e3; // 21:05
      const { launches, eng, look, update } = await makeHarness(recycledT0, recycledSeen, startNow);
      expect(launches.scrubOf(launches.launchById('f16')!)?.at).toBe(Date.parse('2026-12-20T20:55:00Z'));
      expect(eng.listenStart('f16', look)).toBe(true);
      expect(eng.listening()).toMatchObject({ id: 'f16', t0: recycledT0 });

      const reloadAt = origT0 + 10 * 60e3; // 21:10: data file reports same move noticed 15 min earlier (20:40)
      await vi.advanceTimersByTimeAsync(reloadAt - startNow);
      await update(recycledT0, 'Go', [
        ['2026-12-20T20:20:00Z', new Date(origT0).toISOString(), 'MIN', 'Go'],
        ['2026-12-20T20:40:00Z', new Date(recycledT0).toISOString(), 'MIN', 'Go'],
        ['2026-12-20T20:55:00Z', new Date(recycledT0).toISOString(), 'MIN', 'Go'],
      ], reloadAt);
      expect(launches.scrubOf(launches.launchById('f16')!)?.at).toBe(Date.parse('2026-12-20T20:40:00Z'));
      expect(eng.listening()).toMatchObject({ id: 'f16', t0: recycledT0 });
      eng.listenStop();
    }

    // 6. Recycled by 3 h, armed, then moved by 10 min -> still armed, at the new time
    {
      const recycledSeen = [
        ['2026-12-20T20:40:00Z', new Date(origT0).toISOString(), 'MIN', 'Go'],
        ['2026-12-20T20:55:00Z', new Date(recycledT0).toISOString(), 'MIN', 'Go'],
      ];
      const startNow = origT0 + 5 * 60e3; // 21:05
      const movedT0 = recycledT0 + 10 * 60e3; // 00:10
      const { eng, look, update } = await makeHarness(recycledT0, recycledSeen, startNow);
      expect(eng.listenStart('f16', look)).toBe(true);
      expect(eng.listening()).toMatchObject({ id: 'f16', t0: recycledT0 });

      const moveAt = origT0 + 15 * 60e3; // 21:15
      await vi.advanceTimersByTimeAsync(moveAt - startNow);
      await update(movedT0, 'Go', [
        ...recycledSeen,
        [new Date(moveAt).toISOString(), new Date(movedT0).toISOString(), 'MIN', 'Go'],
      ], moveAt);
      expect(eng.listening()).toMatchObject({ id: 'f16', t0: movedT0 });
      eng.listenStop();
    }

    // 7. Recycled by 3 h, armed 10 min later, then moved to the next day an hour after that -> stopped
    {
      const recycleAt = Date.parse('2026-12-20T20:55:00Z');
      const recycledSeen = [
        ['2026-12-20T20:40:00Z', new Date(origT0).toISOString(), 'MIN', 'Go'],
        [new Date(recycleAt).toISOString(), new Date(recycledT0).toISOString(), 'MIN', 'Go'],
      ];
      const armAt = recycleAt + 10 * 60e3; // 21:05 (10 min after recycle)
      const { eng, look, update } = await makeHarness(recycledT0, recycledSeen, armAt);
      expect(eng.listenStart('f16', look)).toBe(true);
      expect(eng.listening()).toMatchObject({ id: 'f16', t0: recycledT0 });

      const moveNextDayAt = armAt + 60 * 60e3; // 22:05 (1 h after arming, within 3 h cluster window)
      await vi.advanceTimersByTimeAsync(moveNextDayAt - armAt);
      await update(nextDayT0, 'TBC', [
        ...recycledSeen,
        [new Date(moveNextDayAt).toISOString(), new Date(nextDayT0).toISOString(), 'MIN', 'TBC'],
      ], moveNextDayAt);
      expect(eng.listening()).toBeNull();
    }
  });

  it('stays silent, and breaks nothing, while the audio clock has no time yet (an iPhone whose sound output is not ready, #121)', async () => {
    const strict = () => { const p = makeParam(), f = (v: number, t = 0) => { if (!Number.isFinite(v) || !Number.isFinite(t)) throw new TypeError('The provided value is non-finite'); p.value = v; }; return { ...p, setValueAtTime: f, linearRampToValueAtTime: f, exponentialRampToValueAtTime: f }; };
    class NoClock extends FakeAudioContext { currentTime = NaN; createOscillator() { return { ...super.createOscillator(), frequency: strict() } as any; } createGain() { return { ...super.createGain(), gain: strict() } as any; } }
    (window as any).AudioContext = NoClock; (globalThis as any).AudioContext = NoClock;
    const eng = await import('../src/sound/engine'), sand = await import('../src/sound/sand'); uninstallSound = eng.installSound(); window.dispatchEvent(new Event('pointerdown')); window.dispatchEvent(new Event('pointerup')); eng.listenStart('x', () => ({ t0: Date.now() + 1e6, status: 'Go' }));
    vi.advanceTimersByTime(500);
    const all = () => { for (const k of ['tick', 'press', 'confirm', 'alert', 'error']) { vi.advanceTimersByTime(100); eng.uiSound(k as any); } eng.hoverSound(); eng.sting('liftoff' as any); eng.liftoffHero(Date.now()); eng.replayIgnition(0); sand.globeSand({ kind: 0, t0: performance.now(), spread: 1, dur: 2 } as any); };
    expect(all).not.toThrow(); const C = FakeAudioContext.instances[0]; expect(C).toBeTruthy(); expect(C.oscStarts).toEqual([]);
    C.currentTime = 1; vi.advanceTimersByTime(100); eng.uiSound('confirm' as any); expect(C.oscStarts.length).toBeGreaterThan(0);   // and it plays again as soon as there is one
  });
});
