// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Drum, Z } from '../src/launch/LaunchDay.js';
// a drum without its picture: only time, scale and motion
const make = (o = {}) => { const d = new Drum({ l: { net: '2026-12-21T21:13:57Z', rocket: 'Starship', timeline: [[-3600, 'Prop load'], [0, 'Liftoff'], [58, 'Max-Q'], [138, 'MECO'], [488, 'SECO'], [2087, 'Deploy'], [80400, 'Entry'], [81129, 'Catch']] }, preview: true, ...o }); d.W = () => 300; d.draw = function () { this.autoZoom(); }; d.setState = function (s) { Object.assign(this.state, s); }; d.tell = () => {}; d.reduce = false; return d; };
let frames = [], clock = 0; const frame = ms => { clock += ms; const q = frames; frames = []; q.forEach(f => f(clock)); };
beforeEach(() => { frames = []; clock = 1000; vi.stubGlobal('requestAnimationFrame', f => frames.push(f)); vi.stubGlobal('cancelAnimationFrame', () => {}); vi.spyOn(performance, 'now').mockImplementation(() => clock); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
describe('the drum', () => {
  it('plays in real time however late the pictures come', () => {
    const d = make(); d.state.sp = 0; d.setS(-10, true); d.play(); const s0 = d.s; for (let i = 0; i < 10; i++) frame(16); for (let i = 0; i < 9; i++) frame(400); frame(240); expect(d.s - s0).toBeCloseTo(4, 1);
  });
  it('never runs backwards, even when the first picture is older than its start', () => { const d = make(); d.setS(20, true); d.play(); const s0 = d.s; clock -= 900; frame(0); expect(d.s).toBeGreaterThanOrEqual(s0 - 1e-6); });
  it('changes its scale in small steps, never in one jump', () => {
    const d = make(); d.setS(400, true); for (let i = 0; i < 200; i++) frame(16); let last = d.pps(), worst = 1; const e = { deltaX: 0, deltaY: 60, preventDefault() {} };
    for (let i = 0; i < 160; i++) { d.wheel(e); frame(16); const k = d.pps(); worst = Math.max(worst, last / k, k / last); last = k; } expect(d.s).toBeGreaterThan(600); expect(worst).toBeLessThan(1.12);
  });
  it('keeps its scale while a finger holds it', () => {
    const d = make(); d.setS(480, true); for (let i = 0; i < 200; i++) frame(16); const k = d.pps(); d.slot = { classList: { add() {}, remove() {} }, setPointerCapture() {} , contains: () => true, setAttribute() {} }; d.cv = {}; d.local = e => e.x; d.down({ button: 0, x: 200, pointerId: 1 }); for (let i = 0; i < 40; i++) { d.move({ x: 200 - i * 6 }); frame(16); } expect(d.pps()).toBe(k); expect(d.s).toBeGreaterThan(488);
  });
  it('shows marks at a readable distance at any scale', () => { const d = make(); for (const k of [.02, .1, .3, 1, 3, 9, 16]) { d.k = k; const gap = d.spt() * k; if (k > 9 / Z[Z.length - 1][0]) expect(gap).toBeGreaterThanOrEqual(8.9); } });
});
