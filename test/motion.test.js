// @vitest-environment happy-dom
// Cadence motion: Pearl drop for the "…" menu and slide + swipe-to-close for the About and Feedback sheets.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import motion, { buildPearlFrames, MORE_SQUASH_FRAMES, canStartSheetDrag, shouldCloseOnRelease, attachSheetDrag } from '../src/proto/motion.js';
import routes from '../src/proto/routes.js';
import globe from '../src/proto/globe.js';
import settings from '../src/proto/settings.js';
import light from '../src/proto/light.js';
import planet from '../src/proto/planet.js';
import globeShaders from '../src/proto/globe-shaders.js';
import render from '../src/proto/render.js';

describe('Cadence Pearl drop keyframes', () => {
  it('computes the exact 6 Pearl drop frames from trigger T to menu F', () => {
    const F = { left: 990, top: 62, width: 270, height: 420 };
    const T = { left: 1216, top: 8, width: 44, height: 44, bottom: 52 };
    const frames = buildPearlFrames(F, T);
    expect(frames).toHaveLength(6);
    expect(frames.map(f => f.offset)).toEqual([0, .22, .42, .64, .82, 1]);
    expect(frames[0]).toEqual({
      offset: 0,
      transform: `translate(${T.left - F.left}px, ${T.top - F.top}px) scale(${T.width / F.width}, ${T.height / F.height})`,
      borderRadius: '34%',
      opacity: 0,
    });
    expect(frames[1].borderRadius).toBe('45% 45% 50% 50% / 30% 30% 70% 70%');
    expect(frames[1].opacity).toBe(1);
    const cx = T.left + T.width / 2;
    expect(frames[2].transform).toBe(`translate(${cx - 16 - F.left}px, ${T.bottom + 30 - F.top}px) scale(${32 / F.width}, ${36 / F.height})`);
    expect(frames[2].borderRadius).toBe('50% 50% 50% 50% / 45% 45% 55% 55%');
    expect(frames[3].transform).toBe(`translate(-6px, 8px) scale(${(F.width + 12) / F.width}, ${F.height * .86 / F.height})`);
    expect(frames[3].borderRadius).toBe('12%');
    expect(frames[4].transform).toBe(`translate(3px, -2px) scale(${(F.width - 6) / F.width}, ${F.height * 1.02 / F.height})`);
    expect(frames[4].borderRadius).toBe('7%');
    expect(frames[5]).toEqual({ offset: 1, transform: 'none', borderRadius: '18px', opacity: 1 });
  });

  it('defines the exact More button squash frames', () => {
    expect(MORE_SQUASH_FRAMES).toEqual([
      { offset: 0, transform: 'scaleY(1)' },
      { offset: .25, transform: 'scaleY(.84) translateY(2px)' },
      { offset: .55, transform: 'scaleY(1.05)' },
      { offset: 1, transform: 'scaleY(1)' },
    ]);
  });

  it('adds no duplicate method keys across Logic mixins', () => {
    const seen = new Set();
    for (const m of [routes, globe, settings, light, planet, globeShaders, render, motion]) {
      for (const k of Object.keys(m)) {
        expect(seen.has(k), `duplicate mixin key: ${k}`).toBe(false);
        seen.add(k);
      }
    }
  });
});

describe('Sheet swipe-to-close rules', () => {
  it('enforces release thresholds (>120 px or >0.6 px/ms past 40 px)', () => {
    expect(shouldCloseOnRelease(121, 500)).toBe(true);
    expect(shouldCloseOnRelease(120, 500)).toBe(false);
    expect(shouldCloseOnRelease(50, 50)).toBe(true);   // 1.0 px/ms > 0.6 and > 40
    expect(shouldCloseOnRelease(40, 20)).toBe(false);  // not > 40
    expect(shouldCloseOnRelease(60, 200)).toBe(false); // 0.3 px/ms <= 0.6
  });

  it('allows drag start only from handle/title (any pointer) or sheet top (touch), never interactive controls', () => {
    document.body.innerHTML = `
      <div class="sh-panel">
        <div class="sh-handle"></div>
        <div class="sh-head">
          <div class="title">About</div>
          <button class="close-btn">X</button>
        </div>
        <div class="body-copy">Text</div>
        <input type="checkbox" />
        <textarea></textarea>
        <a href="#">link</a>
        <div role="slider"></div>
        <canvas></canvas>
      </div>`;
    const sheet = document.querySelector('.sh-panel');
    sheet.scrollTop = 0;

    // Handle & title row: any pointer
    for (const pt of ['mouse', 'touch', 'pen']) {
      expect(canStartSheetDrag(sheet.querySelector('.sh-handle'), sheet, pt)).toBe(true);
      expect(canStartSheetDrag(sheet.querySelector('.title'), sheet, pt)).toBe(true);
      expect(canStartSheetDrag(sheet.querySelector('.close-btn'), sheet, pt)).toBe(false);
    }

    // Body: touch only while scrolled to top
    expect(canStartSheetDrag(sheet.querySelector('.body-copy'), sheet, 'touch')).toBe(true);
    expect(canStartSheetDrag(sheet.querySelector('.body-copy'), sheet, 'mouse')).toBe(false);
    sheet.scrollTop = 20;
    expect(canStartSheetDrag(sheet.querySelector('.body-copy'), sheet, 'touch')).toBe(false);
    expect(canStartSheetDrag(sheet.querySelector('.sh-handle'), sheet, 'touch')).toBe(true);
    sheet.scrollTop = 0;

    // Interactive elements never start a drag
    for (const sel of ['input', 'textarea', 'button', 'a', '[role="slider"]', 'canvas']) {
      expect(canStartSheetDrag(sheet.querySelector(sel), sheet, 'touch')).toBe(false);
    }
  });

  it('requires 8 px down to begin, cancels on 8 px up, updates transform/scrim, and fires tick haptic on dismiss', () => {
    const vib = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: vib, configurable: true });
    document.body.innerHTML = `<div class="sh-scrim on"></div><div class="sh-panel on"><div class="sh-handle"></div><div class="body-copy">Hi</div></div>`;
    const sheet = document.querySelector('.sh-panel');
    const scrim = document.querySelector('.sh-scrim');
    Object.defineProperty(sheet, 'offsetHeight', { value: 400, configurable: true });
    const onClose = vi.fn();
    const detach = attachSheetDrag(sheet, () => scrim, onClose, () => true);

    const pe = (type, clientY, pointerType = 'mouse', pointerId = 1) =>
      new PointerEvent(type, { bubbles: true, clientY, pointerType, pointerId, button: 0 });
    const handle = sheet.querySelector('.sh-handle');

    // 1. Move 8 px UP first cancels the drag
    handle.dispatchEvent(pe('pointerdown', 200));
    sheet.dispatchEvent(pe('pointermove', 190)); // -10 px -> cancelled
    sheet.dispatchEvent(pe('pointermove', 380)); // would be +180 px, ignored
    sheet.dispatchEvent(pe('pointerup', 380));
    expect(onClose).not.toHaveBeenCalled();
    expect(sheet.style.transform).toBe('');

    // 2. Short drag (60 px slow) moves sheet & scrim, then springs back on release
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    handle.dispatchEvent(pe('pointerdown', 100));
    sheet.dispatchEvent(pe('pointermove', 105)); // < 8 px -> not active yet
    expect(sheet.style.transform).toBe('');
    now = 1400;
    sheet.dispatchEvent(pe('pointermove', 160)); // +60 px -> active
    expect(sheet.style.transform).toBe('translate(-50%, 60px)');
    expect(Number(scrim.style.opacity)).toBeCloseTo(1 - 60 / 400, 3);
    sheet.dispatchEvent(pe('pointerup', 160));
    expect(onClose).not.toHaveBeenCalled();
    expect(sheet.style.transform).toBe('');
    expect(scrim.style.opacity).toBe('');

    // 3. Drag > 120 px closes and fires 'tick' haptic ([8])
    now = 2000;
    handle.dispatchEvent(pe('pointerdown', 100));
    now = 2500;
    sheet.dispatchEvent(pe('pointermove', 240)); // +140 px
    expect(sheet.style.transform).toBe('translate(-50%, 140px)');
    sheet.dispatchEvent(pe('pointerup', 240));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(vib).toHaveBeenCalledWith([8]);

    detach();
    vi.restoreAllMocks();
  });
});

describe('Menu and sheet closing lifecycle (no stray pearl body or scrim)', () => {
  beforeEach(() => { document.body.innerHTML = ''; vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('opening About while menu is closing leaves no stray pearl body or scrim', () => {
    document.body.innerHTML = `
      <div class="ap">
        <header>
          <button class="xmore"></button>
          <div class="xmenu-scrim"></div>
          <div class="xmenu"><button class="xrow">About</button></div>
        </header>
      </div>`;
    const rootEl = document.querySelector('.ap');
    const menuEl = document.querySelector('.xmenu');
    const moreBtnEl = document.querySelector('.xmore');
    menuEl.getBoundingClientRect = () => ({ left: 100, top: 62, width: 270, height: 300, right: 370, bottom: 362 });
    moreBtnEl.getBoundingClientRect = () => ({ left: 320, top: 8, width: 44, height: 44, right: 364, bottom: 52 });

    const fakeAnim = () => {
      let resolve;
      const finished = new Promise(r => { resolve = r; });
      return { finished, playbackRate: 1, currentTime: 0, cancel: vi.fn(() => resolve()), _done: resolve };
    };
    const mockAnimate = vi.fn(() => fakeAnim());
    HTMLElement.prototype.animate = mockAnimate;

    const host = Object.assign({
      state: { more: true, moreIn: true, moreClosing: false, about: false, aboutIn: false, aboutClosing: false },
      rootEl, menuEl, moreBtnEl,
      motionOn: () => true,
      setState(patch, cb) { Object.assign(this.state, patch); if (cb) cb(); },
    }, motion);

    // Start closing menu
    host.closeMore();
    expect(host.state.more).toBe(false);
    expect(host.state.moreClosing).toBe(true);
    expect(rootEl.querySelectorAll('.xpearl')).toHaveLength(1);

    // Open About while menu is still closing
    host.openAbout();
    expect(host.state.about).toBe(true);
    // Must not spawn a second pearl body
    expect(rootEl.querySelectorAll('.xpearl')).toHaveLength(1);

    // Finish timers -> pearl removed, menu unmounted (moreClosing: false)
    vi.advanceTimersByTime(1000);
    expect(rootEl.querySelectorAll('.xpearl')).toHaveLength(0);
    expect(host.state.moreClosing).toBe(false);
    expect(host.state.moreIn).toBe(false);
    expect(host.state.about).toBe(true);
  });

  it('skips Pearl drop animation under reduced motion', () => {
    document.body.innerHTML = `<div class="ap"><header><button class="xmore"></button><div class="xmenu"><button class="xrow">Light</button></div></header></div>`;
    const rootEl = document.querySelector('.ap');
    const menuEl = document.querySelector('.xmenu');
    const moreBtnEl = document.querySelector('.xmore');
    const mockAnimate = vi.fn();
    HTMLElement.prototype.animate = mockAnimate;

    const host = Object.assign({
      state: { more: false, moreIn: false, moreClosing: false },
      rootEl, menuEl, moreBtnEl,
      motionOn: () => false,
      setState(patch, cb) { Object.assign(this.state, patch); if (cb) cb(); },
    }, motion);

    host.openMore(false);
    expect(host.state.more).toBe(true);
    expect(host.state.moreIn).toBe(true);
    expect(mockAnimate).not.toHaveBeenCalled();
    expect(rootEl.querySelectorAll('.xpearl')).toHaveLength(0);

    host.closeMore();
    expect(host.state.more).toBe(false);
    expect(host.state.moreClosing).toBe(false);
    expect(mockAnimate).not.toHaveBeenCalled();
  });
});
