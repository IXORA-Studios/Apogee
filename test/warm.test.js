// Fire, fog and smoke are each drawn once unseen, so their first real picture takes no longer than the next (src/close/near/stage.js).
import { describe, it, expect } from 'vitest';
import { NearStage } from '../src/close/near/stage.js';
const stage = o => { const drawn = []; return { drawn, done: { fire: false, fog: false, smoke: false }, shipIn: true, boostIn: true, ship: { ok: true, lv: 1 }, boost: { ok: true, lv: 0 }, elv: { boost0: 0 }, draw(who, S, q, c) { drawn.push({ who, thr: q.eng.map(e => e.thr), vapour: q.air.vapour, fade: c.fade, vp: c.vp }); this.elv.boost0 = 2; this.boost.lv = 2; }, ...o }; };
const q = { eng: [{ thr: 0, tx: 0 }, { thr: 0, tx: 0 }], air: { p: 1, vapour: 0, plasma: 0 } }, run = (s, n = 1) => { let clouds = 0; const left = []; for (let i = 0; i < n; i++) left.push(NearStage.prototype.warm.call(s, 'boost', {}, q, { fade: 1, vp: [0, 0, 2346, 1337] }, () => clouds++)); return { left, clouds }; };
describe('fire, fog and smoke before they are needed', () => {
  it('are drawn once each, one a picture, and nobody can see them', () => {
    const s = stage(), r = run(s, 8); expect(r.clouds).toBe(1); expect(r.left).toEqual([true, true, false, false, false, false, false, false]);
    expect(s.drawn).toEqual([{ who: 'boost', thr: [1, 1], vapour: 0, fade: 0, vp: [0, 0, 24, 24] }, { who: 'boost', thr: [0, 0], vapour: 1, fade: 0, vp: [0, 0, 24, 24] }]); expect(q.eng[0].thr).toBe(0); expect(q.air.vapour).toBe(0);
    expect([s.elv.boost0, s.ship.lv, s.boost.lv]).toEqual([0, 1, 0]);
  });
  it('wait until both craft have arrived, and ask for no picture meanwhile', () => { for (const o of [{ shipIn: false }, { boostIn: false }, { ship: { ok: false } }, { boost: { ok: false } }, { bad: true }]) { const s = stage(o); expect(run(s, 3)).toEqual({ left: [false, false, false], clouds: 0 }); expect(s.drawn.length).toBe(0); } });
  it('leave out what has been seen for real', () => { const s = stage({ done: { fire: true, fog: false, smoke: true } }); expect(run(s, 3).left).toEqual([false, false, false]); expect(s.drawn.length).toBe(1); });
});
