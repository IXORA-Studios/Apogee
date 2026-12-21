// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, h } from 'preact';
import { Logic, lowFrostSignals } from '../src/proto/logic.js';

const origCores = Object.getOwnPropertyDescriptor(navigator, 'hardwareConcurrency');
const origMem = Object.getOwnPropertyDescriptor(navigator, 'deviceMemory');
const origConn = Object.getOwnPropertyDescriptor(navigator, 'connection');
const origBat = Object.getOwnPropertyDescriptor(navigator, 'getBattery');

function setNav({ cores = 8, mem = 8, saveData = false, battery = null as null | { charging: boolean; level: number } } = {}) {
  Object.defineProperty(navigator, 'hardwareConcurrency', { configurable: true, value: cores });
  Object.defineProperty(navigator, 'deviceMemory', { configurable: true, value: mem });
  Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData } });
  if (battery) {
    const listeners: Record<string, (() => void)[]> = {};
    const batObj = {
      ...battery,
      addEventListener(ev: string, fn: () => void) { (listeners[ev] ||= []).push(fn); },
      emit(ev: string) { (listeners[ev] || []).forEach(fn => fn()); },
    };
    Object.defineProperty(navigator, 'getBattery', { configurable: true, value: () => Promise.resolve(batObj) });
    return batObj;
  }
  Object.defineProperty(navigator, 'getBattery', { configurable: true, value: undefined });
  return null;
}

describe('lowp opaque-fill signals vs lowPower() (#48 G7)', () => {
  let container: HTMLDivElement | null = null;

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
  });

  afterEach(() => {
    if (container) { render(null, container); container.remove(); container = null; }
    vi.useRealTimers();
    if (origCores) Object.defineProperty(navigator, 'hardwareConcurrency', origCores);
    if (origMem) Object.defineProperty(navigator, 'deviceMemory', origMem); else delete (navigator as any).deviceMemory;
    if (origConn) Object.defineProperty(navigator, 'connection', origConn); else delete (navigator as any).connection;
    if (origBat) Object.defineProperty(navigator, 'getBattery', origBat); else delete (navigator as any).getBattery;
  });

  it('lowFrostSignals matches only Data Saver, low battery off charger, <= 2 cores, or <= 2 GB memory', () => {
    // Normal and mid-tier (4 cores / 4 GB) do NOT trigger lowp
    expect(lowFrostSignals({ hardwareConcurrency: 8, deviceMemory: 8, connection: { saveData: false } }, false)).toBe(false);
    expect(lowFrostSignals({ hardwareConcurrency: 4, deviceMemory: 4, connection: { saveData: false } }, false)).toBe(false);
    expect(lowFrostSignals({ hardwareConcurrency: 3, deviceMemory: 3, connection: { saveData: false } }, false)).toBe(false);
    expect(lowFrostSignals({}, false)).toBe(false);

    // Narrow lowp triggers
    expect(lowFrostSignals({ hardwareConcurrency: 2, deviceMemory: 8, connection: { saveData: false } }, false)).toBe(true);
    expect(lowFrostSignals({ hardwareConcurrency: 1, deviceMemory: 8, connection: { saveData: false } }, false)).toBe(true);
    expect(lowFrostSignals({ hardwareConcurrency: 8, deviceMemory: 2, connection: { saveData: false } }, false)).toBe(true);
    expect(lowFrostSignals({ hardwareConcurrency: 8, deviceMemory: 1, connection: { saveData: false } }, false)).toBe(true);
    expect(lowFrostSignals({ hardwareConcurrency: 8, deviceMemory: 8, connection: { saveData: true } }, false)).toBe(true);
    expect(lowFrostSignals({ hardwareConcurrency: 8, deviceMemory: 8, connection: { saveData: false } }, true)).toBe(true);
  });

  it('4 cores / 4 GB sets lowPower() for motion but does NOT add lowp class on root', () => {
    setNav({ cores: 4, mem: 4, saveData: false });
    const inst = new Logic({ scenario: 'Hours out (confirmed)', motion: true });
    expect(inst.lowPower()).toBe(true);
    expect(inst.lowFrost()).toBe(false);
    expect(inst.renderVals().rootCls.split(/\s+/)).not.toContain('lowp');
  });

  it('sets lowp on rootCls for <= 2 cores, <= 2 GB memory, Data Saver, and <= 20% battery not charging', async () => {
    // <= 2 cores
    setNav({ cores: 2, mem: 8, saveData: false });
    expect(new Logic({ scenario: 'Hours out (confirmed)', motion: true }).renderVals().rootCls.split(/\s+/)).toContain('lowp');

    // <= 2 GB memory
    setNav({ cores: 8, mem: 2, saveData: false });
    expect(new Logic({ scenario: 'Hours out (confirmed)', motion: true }).renderVals().rootCls.split(/\s+/)).toContain('lowp');

    // Data Saver
    setNav({ cores: 8, mem: 8, saveData: true });
    expect(new Logic({ scenario: 'Hours out (confirmed)', motion: true }).renderVals().rootCls.split(/\s+/)).toContain('lowp');

    // Battery at 20% not charging vs charging vs 21% not charging
    const bat = setNav({ cores: 8, mem: 8, saveData: false, battery: { charging: false, level: 0.21 } })!;
    let lastCls = '';
    class Host extends Logic {
      render() { lastCls = this.renderVals().rootCls; return h('div', { class: 'ap ' + lastCls }); }
    }
    container = document.createElement('div');
    document.body.appendChild(container);
    render(h(Host as any, { scenario: 'Hours out (confirmed)', motion: true }), container);
    await Promise.resolve();
    expect(lastCls.split(/\s+/)).not.toContain('lowp');

    // Drops to 20% while discharging -> adds lowp
    bat.level = 0.2;
    bat.emit('levelchange');
    await Promise.resolve();
    expect(lastCls.split(/\s+/)).toContain('lowp');

    // Plugged in at 20% -> removes lowp
    bat.charging = true;
    bat.emit('chargingchange');
    await Promise.resolve();
    expect(lastCls.split(/\s+/)).not.toContain('lowp');
  });
});
