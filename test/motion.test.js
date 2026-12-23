// @vitest-environment happy-dom
// Cadence motion: Pearl drop for the "…" menu and slide + swipe-to-close for the About and Feedback sheets.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { h, render as preactRender } from 'preact';
import motion, { buildPearlFrames, MORE_SQUASH_FRAMES, canStartSheetDrag, shouldCloseOnRelease, attachSheetDrag } from '../src/proto/motion.js';
import { Logic } from '../src/proto/logic.js';
import template from '../src/proto/template.js';
import { Palette } from '../src/search/Palette.js';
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

describe('Findings 20 & 34: sheet/menu focus, keyboard navigation, and lifecycle races', () => {
  const origRO = globalThis.ResizeObserver;
  const origIO = globalThis.IntersectionObserver;
  const origAnimate = HTMLElement.prototype.animate;

  beforeEach(() => {
    document.body.innerHTML = '';
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    HTMLElement.prototype.animate = origAnimate;
    globalThis.ResizeObserver = origRO;
    globalThis.IntersectionObserver = origIO;
    document.body.innerHTML = '';
  });

  function makeSheetHost() {
    document.body.innerHTML = `
      <div class="ap">
        <button class="xmore">More</button>
        <input class="ext-input" type="text" />
        <div class="sh-scrim about-scrim"></div>
        <div class="glass sh-panel about-panel" role="dialog" aria-modal="true" tabindex="-1" style="outline:none">
          <div class="sh-handle"></div>
          <div class="sh-head"><button class="about-close">Close</button></div>
          <button class="about-switch" role="switch">Crash reports</button>
          <button class="about-done">Done</button>
        </div>
        <div class="sh-scrim fb-scrim"></div>
        <div class="glass sh-panel fb-panel" role="dialog" aria-modal="true" tabindex="-1" style="outline:none">
          <div class="sh-handle"></div>
          <div class="sh-head"><button class="fb-close">Close</button></div>
          <textarea class="fbta"></textarea>
          <button class="fb-send">Send</button>
        </div>
      </div>`;
    const rootEl = document.querySelector('.ap');
    const moreBtnEl = document.querySelector('.xmore');
    const extInput = document.querySelector('.ext-input');
    const aboutScrim = document.querySelector('.about-scrim');
    const aboutPanel = document.querySelector('.about-panel');
    const fbScrim = document.querySelector('.fb-scrim');
    const fbPanel = document.querySelector('.fb-panel');
    Object.defineProperty(aboutPanel, 'offsetHeight', { value: 400, configurable: true });
    Object.defineProperty(fbPanel, 'offsetHeight', { value: 400, configurable: true });

    const syncClasses = state => {
      aboutScrim.classList.toggle('on', !!state.aboutIn);
      aboutPanel.classList.toggle('on', !!state.aboutIn);
      aboutPanel.classList.toggle('closing', !!state.aboutClosing);
      fbScrim.classList.toggle('on', !!state.fbIn);
      fbPanel.classList.toggle('on', !!state.fbIn);
      fbPanel.classList.toggle('closing', !!state.fbClosing);
    };

    const host = Object.assign({
      state: {
        more: false, moreIn: false, moreClosing: false,
        about: false, aboutIn: false, aboutClosing: false,
        fb: false, fbIn: false, fbClosing: false,
      },
      rootEl,
      moreBtnEl,
      motionOn: () => true,
      setState(patch, cb) {
        Object.assign(this.state, patch);
        syncClasses(this.state);
        if (cb) cb();
      },
    }, motion);

    host.sheetScrimRef('about')(aboutScrim);
    host.sheetPanelRef('about')(aboutPanel);
    host.sheetScrimRef('fb')(fbScrim);
    host.sheetPanelRef('fb')(fbPanel);

    return { host, moreBtnEl, extInput, aboutScrim, aboutPanel, fbScrim, fbPanel };
  }

  it('focuses the sheet panel itself (not the textarea), traps Tab inside, and closes the other sheet on open', () => {
    const { host, moreBtnEl, fbPanel, aboutPanel } = makeSheetHost();
    moreBtnEl.focus();

    // Open Feedback: panel gets focus, NOT textarea (so phone keyboard doesn't jump up)
    host.openFb();
    expect(document.activeElement).toBe(fbPanel);
    expect(fbPanel.getAttribute('tabindex')).toBe('-1');
    expect(fbPanel.style.outlineStyle).toBe('none');
    expect(document.activeElement).not.toBe(fbPanel.querySelector('.fbta'));

    const fbClose = fbPanel.querySelector('.fb-close');
    const fbSend = fbPanel.querySelector('.fb-send');

    // Tab from panel goes to first focusable control
    fbPanel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(fbClose);

    // Shift+Tab from first wraps to last
    fbClose.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(fbSend);

    // Tab from last wraps back to first
    fbSend.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(fbClose);

    // Opening About while Feedback is open closes Feedback and focuses About panel
    host.openAbout();
    expect(host.state.about).toBe(true);
    expect(host.state.fb).toBe(false);
    expect(host.state.fbClosing).toBe(true);
    expect(document.activeElement).toBe(aboutPanel);

    // Finish Feedback close -> must NOT steal focus away from About panel
    vi.advanceTimersByTime(500);
    expect(host.state.fbClosing).toBe(false);
    expect(document.activeElement).toBe(aboutPanel);

    // Tab stays trapped inside About panel
    const aboutClose = aboutPanel.querySelector('.about-close');
    const aboutDone = aboutPanel.querySelector('.about-done');
    aboutPanel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(aboutDone);
    aboutDone.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(aboutClose);

    host.cleanupMotion();
  });

  it('reopening a closing sheet five times leaves no extra transitionend listeners', () => {
    const { host, aboutPanel, aboutScrim } = makeSheetHost();
    let panelActive = 0, scrimActive = 0, maxPanelActive = 0, maxScrimActive = 0;

    const origPanelAdd = aboutPanel.addEventListener.bind(aboutPanel);
    const origPanelRem = aboutPanel.removeEventListener.bind(aboutPanel);
    vi.spyOn(aboutPanel, 'addEventListener').mockImplementation((type, fn, opts) => {
      if (type === 'transitionend') { panelActive++; maxPanelActive = Math.max(maxPanelActive, panelActive); }
      return origPanelAdd(type, fn, opts);
    });
    vi.spyOn(aboutPanel, 'removeEventListener').mockImplementation((type, fn, opts) => {
      if (type === 'transitionend') panelActive--;
      return origPanelRem(type, fn, opts);
    });

    const origScrimAdd = aboutScrim.addEventListener.bind(aboutScrim);
    const origScrimRem = aboutScrim.removeEventListener.bind(aboutScrim);
    vi.spyOn(aboutScrim, 'addEventListener').mockImplementation((type, fn, opts) => {
      if (type === 'transitionend') { scrimActive++; maxScrimActive = Math.max(maxScrimActive, scrimActive); }
      return origScrimAdd(type, fn, opts);
    });
    vi.spyOn(aboutScrim, 'removeEventListener').mockImplementation((type, fn, opts) => {
      if (type === 'transitionend') scrimActive--;
      return origScrimRem(type, fn, opts);
    });

    host.openAbout();
    vi.advanceTimersByTime(500);
    expect(panelActive).toBe(0);
    expect(scrimActive).toBe(0);

    for (let i = 0; i < 5; i++) {
      host.closeAbout();
      expect(host.state.aboutClosing).toBe(true);
      vi.advanceTimersByTime(100); // mid-close, well before 460 ms
      host.openAbout();
      expect(host.state.about).toBe(true);
      expect(host.state.aboutClosing).toBe(false);
      vi.advanceTimersByTime(100);
    }

    // Never accumulated extra listeners across the 5 reopen cycles
    expect(maxPanelActive).toBeLessThanOrEqual(1);
    expect(maxScrimActive).toBeLessThanOrEqual(1);

    // Let close finish cleanly -> zero listeners remain
    host.closeAbout();
    vi.advanceTimersByTime(500);
    expect(panelActive).toBe(0);
    expect(scrimActive).toBe(0);
    expect(host.state.about).toBe(false);
    expect(host.state.aboutClosing).toBe(false);

    host.cleanupMotion();
  });

  it('Escape during an active drag cancels the drag, ignores further pointer events, and ends closed', () => {
    const { host, aboutPanel, aboutScrim } = makeSheetHost();
    host.openAbout();
    vi.advanceTimersByTime(500);
    expect(aboutPanel.style.pointerEvents).toBe('');

    const pe = (type, clientY, pointerId = 7) =>
      new PointerEvent(type, { bubbles: true, clientY, pointerType: 'mouse', pointerId, button: 0 });
    const handle = aboutPanel.querySelector('.sh-handle');

    // Start dragging down 80 px
    handle.dispatchEvent(pe('pointerdown', 100));
    aboutPanel.dispatchEvent(pe('pointermove', 180));
    expect(aboutPanel.style.transform).toBe('translate(-50%, 80px)');
    expect(aboutPanel.style.transition).toBe('none');

    // Escape closes the sheet mid-drag (calls closeAbout -> _closePanel('about', false))
    host.closeAbout();
    expect(host.state.about).toBe(false);
    expect(host.state.aboutClosing).toBe(true);
    expect(aboutPanel.style.transform).toBe('');
    expect(aboutPanel.style.transition).toBe('');
    expect(aboutScrim.style.opacity).toBe('');
    expect(aboutPanel.hasAttribute('data-busy')).toBe(true);
    expect(aboutPanel.style.pointerEvents).toBe('');
    expect(aboutScrim.style.pointerEvents).toBe('');

    // Further pointermove and pointerup during close are ignored
    aboutPanel.dispatchEvent(pe('pointermove', 260));
    expect(aboutPanel.style.transform).toBe('');
    aboutPanel.dispatchEvent(pe('pointerup', 260));
    expect(aboutPanel.style.transform).toBe('');

    // Close finishes cleanly
    vi.advanceTimersByTime(500);
    expect(host.state.about).toBe(false);
    expect(host.state.aboutIn).toBe(false);
    expect(host.state.aboutClosing).toBe(false);

    host.cleanupMotion();
  });

  it('ignores a drag in attachSheetDrag once the sheet gains .closing', () => {
    document.body.innerHTML = `<div class="sh-scrim on"></div><div class="sh-panel on"><div class="sh-handle"></div></div>`;
    const sheet = document.querySelector('.sh-panel');
    const scrim = document.querySelector('.sh-scrim');
    Object.defineProperty(sheet, 'offsetHeight', { value: 400, configurable: true });
    const onClose = vi.fn();
    const detach = attachSheetDrag(sheet, () => scrim, onClose, () => true);

    const pe = (type, clientY) =>
      new PointerEvent(type, { bubbles: true, clientY, pointerType: 'mouse', pointerId: 3, button: 0 });
    const handle = sheet.querySelector('.sh-handle');

    handle.dispatchEvent(pe('pointerdown', 100));
    sheet.dispatchEvent(pe('pointermove', 170));
    expect(sheet.style.transform).toBe('translate(-50%, 70px)');

    // Sheet starts closing while pointer is still moving
    sheet.classList.add('closing');
    sheet.dispatchEvent(pe('pointermove', 300));
    expect(sheet.style.transform).toBe('');
    expect(scrim.style.opacity).toBe('');
    sheet.dispatchEvent(pe('pointerup', 300));
    expect(onClose).not.toHaveBeenCalled();

    detach();
  });

  it('supports menu ArrowDown, ArrowUp, Home, End, Tab-to-close, immediate keyboard focus, and pointer-events gating', () => {
    document.body.innerHTML = `
      <div class="ap">
        <header>
          <button class="xmore">More</button>
          <input class="ext-input" type="text" />
          <div class="xmenu-scrim"></div>
          <div class="xmenu" role="menu">
            <div class="xmh">Appearance</div>
            <button class="xrow" role="menuitemradio" tabindex="-1">Light</button>
            <button class="xrow" role="menuitemradio" tabindex="-1">Dark</button>
            <button class="xrow xphone" role="menuitem" tabindex="-1" style="display:none">Ambient</button>
            <button class="xrow" role="menuitem" tabindex="-1">Feedback</button>
            <button class="xrow" role="menuitem" tabindex="-1">About</button>
          </div>
        </header>
      </div>`;
    const rootEl = document.querySelector('.ap');
    const menuEl = document.querySelector('.xmenu');
    const moreBtnEl = document.querySelector('.xmore');
    const rows = Array.from(menuEl.querySelectorAll('.xrow'));
    const visible = [rows[0], rows[1], rows[3], rows[4]]; // rows[2] is display:none

    menuEl.getBoundingClientRect = () => ({ left: 100, top: 62, width: 270, height: 300, right: 370, bottom: 362 });
    moreBtnEl.getBoundingClientRect = () => ({ left: 320, top: 8, width: 44, height: 44, right: 364, bottom: 52 });

    const fakeAnim = () => {
      let resolve;
      const finished = new Promise(r => { resolve = r; });
      return { finished, playbackRate: 1, currentTime: 0, cancel: vi.fn(() => resolve()), _done: resolve };
    };
    const rowCalls = [];
    HTMLElement.prototype.animate = vi.fn(function (frames, opts) {
      if (this.classList && this.classList.contains('xrow')) rowCalls.push({ el: this, frames, opts });
      return fakeAnim();
    });

    const host = Object.assign({
      state: { more: false, moreIn: false, moreClosing: false, about: false, fb: false },
      rootEl, menuEl, moreBtnEl,
      motionOn: () => true,
      setState(patch, cb) { Object.assign(this.state, patch); if (cb) cb(); },
    }, motion);

    moreBtnEl.focus();
    // Keyboard open focuses the first visible item AT ONCE (no 380 ms delay)
    host.openMore(true);
    expect(document.activeElement).toBe(visible[0]);
    // Menu itself keeps catching taps (no pointer-events: none, no data-busy while opening);
    // each visible row animates pointerEvents from 'none' to 'auto' in its existing fade-in keyframes
    expect(menuEl.style.pointerEvents).toBe('');
    expect(menuEl.hasAttribute('data-busy')).toBe(false);
    expect(rowCalls.length).toBe(visible.length);
    for (const c of rowCalls) {
      expect(c.frames[0].pointerEvents).toBe('none');
      expect(c.frames[c.frames.length - 1].pointerEvents).toBe('auto');
    }

    // ArrowDown steps through visible items, skipping display:none
    menuEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(visible[1]);
    menuEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(visible[2]); // skipped hidden .xphone row

    // End jumps to last, ArrowDown wraps to first
    menuEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(visible[3]);
    menuEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(visible[0]);

    // ArrowUp from first wraps to last, Home jumps back to first
    menuEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(visible[3]);
    menuEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(visible[0]);

    // Once opening animation completes, menu stays interactive with no data-busy
    vi.advanceTimersByTime(1300);
    expect(menuEl.style.pointerEvents).toBe('');
    expect(menuEl.hasAttribute('data-busy')).toBe(false);

    // Tab closes the menu and marks it data-busy (never pointer-events: none on the menu itself)
    menuEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(host.state.more).toBe(false);
    expect(host.state.moreClosing).toBe(true);
    expect(menuEl.hasAttribute('data-busy')).toBe(true);
    expect(menuEl.style.pointerEvents).toBe('');

    vi.advanceTimersByTime(1000);
    expect(host.state.moreClosing).toBe(false);
    host.cleanupMotion();
  });

  it('does not steal focus from a field clicked during sheet or menu close, and restores focus otherwise', () => {
    const { host, moreBtnEl, extInput, aboutPanel } = makeSheetHost();

    // 1. Focus stays inside sheet during close -> returns to opener
    moreBtnEl.focus();
    host.openAbout();
    vi.advanceTimersByTime(500);
    expect(document.activeElement).toBe(aboutPanel);
    host.closeAbout();
    vi.advanceTimersByTime(500);
    expect(document.activeElement).toBe(moreBtnEl);

    // 2. User focuses an external field during sheet close -> focus is NOT stolen
    host.openAbout();
    vi.advanceTimersByTime(500);
    host.closeAbout();
    expect(host.state.aboutClosing).toBe(true);
    extInput.focus();
    expect(document.activeElement).toBe(extInput);
    vi.advanceTimersByTime(500);
    expect(host.state.aboutClosing).toBe(false);
    expect(document.activeElement).toBe(extInput);

    // 3. Same guard for menu close
    document.body.innerHTML = `
      <div class="ap">
        <header>
          <button class="xmore">More</button>
          <input class="ext-input" type="text" />
          <div class="xmenu" role="menu"><button class="xrow" role="menuitem" tabindex="-1">About</button></div>
        </header>
      </div>`;
    const menuEl = document.querySelector('.xmenu');
    const btn = document.querySelector('.xmore');
    const ext2 = document.querySelector('.ext-input');
    menuEl.getBoundingClientRect = () => ({ left: 100, top: 62, width: 270, height: 200, right: 370, bottom: 262 });
    btn.getBoundingClientRect = () => ({ left: 320, top: 8, width: 44, height: 44, right: 364, bottom: 52 });
    const fakeAnim = () => {
      let resolve;
      const finished = new Promise(r => { resolve = r; });
      return { finished, playbackRate: 1, currentTime: 0, cancel: vi.fn(() => resolve()) };
    };
    HTMLElement.prototype.animate = vi.fn(() => fakeAnim());

    const mHost = Object.assign({
      state: { more: false, moreIn: false, moreClosing: false, about: false, fb: false },
      rootEl: document.querySelector('.ap'), menuEl, moreBtnEl: btn,
      motionOn: () => true,
      setState(patch, cb) { Object.assign(this.state, patch); if (cb) cb(); },
    }, motion);

    btn.focus();
    mHost.openMore(true);
    vi.advanceTimersByTime(1300);
    mHost.closeMore();
    ext2.focus();
    vi.advanceTimersByTime(1000);
    expect(document.activeElement).toBe(ext2);
    mHost.cleanupMotion();
  });

  it('uses data-busy on sheets for 200 ms on open and during close without setting pointer-events: none on panel or scrim', () => {
    const css = readFileSync(resolve(__dirname, '../public/styles.css'), 'utf8');
    expect(css).toContain('.sh-panel[data-busy]>*,.xmenu[data-busy]>*{pointer-events:none}');

    const { host, aboutPanel, aboutScrim } = makeSheetHost();

    host.openAbout();
    expect(aboutPanel.hasAttribute('data-busy')).toBe(true);
    expect(aboutPanel.style.pointerEvents).toBe('');
    expect(aboutScrim.style.pointerEvents).toBe('');

    // Still busy at 150 ms, usable at 200 ms
    vi.advanceTimersByTime(150);
    expect(aboutPanel.hasAttribute('data-busy')).toBe(true);
    vi.advanceTimersByTime(50);
    expect(aboutPanel.hasAttribute('data-busy')).toBe(false);

    // Start closing -> data-busy set immediately on panel; panel and scrim keep catching taps
    host.closeAbout();
    expect(aboutPanel.hasAttribute('data-busy')).toBe(true);
    expect(aboutPanel.style.pointerEvents).toBe('');
    expect(aboutScrim.style.pointerEvents).toBe('');

    vi.advanceTimersByTime(500);
    expect(host.state.aboutClosing).toBe(false);
    host.cleanupMotion();
  });

  it('a click on the panel 100 ms after opening leaves the sheet open', () => {
    const { host, aboutPanel, aboutScrim } = makeSheetHost();
    aboutScrim.addEventListener('click', () => host.closeAbout());

    host.openAbout();
    vi.advanceTimersByTime(100);
    expect(aboutPanel.hasAttribute('data-busy')).toBe(true);
    expect(aboutPanel.style.pointerEvents).toBe('');

    // Panel itself catches the tap instead of letting it fall through to the scrim
    aboutPanel.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(host.state.about).toBe(true);
    expect(host.state.aboutClosing).toBe(false);

    vi.advanceTimersByTime(100);
    expect(aboutPanel.hasAttribute('data-busy')).toBe(false);
    host.cleanupMotion();
  });

  it('a click on the panel or scrim during the close changes nothing', () => {
    const { host, aboutPanel, aboutScrim } = makeSheetHost();
    const scrimClick = vi.fn(() => host.closeAbout());
    const bgClick = vi.fn();
    aboutScrim.addEventListener('click', scrimClick);
    document.querySelector('.ap').addEventListener('click', e => {
      if (e.target === e.currentTarget) bgClick();
    });

    host.openAbout();
    vi.advanceTimersByTime(250);
    expect(host.state.about).toBe(true);

    host.closeAbout();
    expect(host.state.about).toBe(false);
    expect(host.state.aboutClosing).toBe(true);
    expect(aboutPanel.hasAttribute('data-busy')).toBe(true);
    expect(aboutPanel.style.pointerEvents).toBe('');
    expect(aboutScrim.style.pointerEvents).toBe('');

    // Clicking panel and scrim during close leaves the close in progress and changes nothing
    aboutPanel.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    aboutScrim.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(host.state.about).toBe(false);
    expect(host.state.aboutClosing).toBe(true);
    expect(aboutPanel.hasAttribute('data-busy')).toBe(true);
    expect(bgClick).not.toHaveBeenCalled();

    vi.advanceTimersByTime(500);
    expect(host.state.about).toBe(false);
    expect(host.state.aboutClosing).toBe(false);
    host.cleanupMotion();
  });

  it('Tab in the search dialog over an open sheet stays in the search and changes scope', async () => {
    const { host, aboutPanel } = makeSheetHost();
    host.openAbout();
    vi.advanceTimersByTime(250);
    expect(document.activeElement).toBe(aboutPanel);

    // Mount the real Search Palette dialog over the open sheet
    const palWrap = document.createElement('div');
    document.body.appendChild(palWrap);
    preactRender(h(Palette, { scope: 'all', onClose: () => {}, motion: false }), palWrap);
    await Promise.resolve();
    const searchInput = palWrap.querySelector('input[type="search"]');
    const activeScope = () => palWrap.querySelector('[role="tab"][aria-selected="true"]')?.textContent;
    expect(searchInput).toBeTruthy();
    expect(activeScope()).toBe('All');
    searchInput.focus();
    expect(document.activeElement).toBe(searchInput);

    // Pressing Tab while focus is in the search dialog must NOT jump into the sheet behind it,
    // and must let Palette's own Tab handler advance the search scope
    searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    await Promise.resolve();
    await Promise.resolve();
    expect(document.activeElement).toBe(searchInput);
    expect(aboutPanel.contains(document.activeElement)).toBe(false);
    expect(activeScope()).not.toBe('All');

    preactRender(null, palWrap);
    palWrap.remove();
    host.cleanupMotion();
  });

  it('renders About, Feedback, and More menu cleanly with no console errors at 390, 768, and 1280 in light and dark', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    globalThis.ResizeObserver = class { observe() {} disconnect() {} };
    globalThis.IntersectionObserver = class { observe() {} disconnect() {} };
    const flush = async () => { await Promise.resolve(); await Promise.resolve(); };

    for (const width of [390, 768, 1280]) {
      for (const dark of [false, true]) {
        Object.defineProperty(window, 'innerWidth', { value: width, configurable: true });
        const box = document.createElement('div');
        document.body.appendChild(box);
        let inst = null;
        class App extends Logic {
          constructor(p) { super(p); inst = this; }
          render() { return template(this.renderVals()); }
        }
        preactRender(h(App, { tab: 'Now', dark, scenario: 'Hours out (confirmed)', motion: false }), box);
        expect(inst).toBeTruthy();

        // Open More menu via keyboard -> focuses first visible item immediately
        inst.openMore(true);
        await flush();
        const menu = box.querySelector('.xmenu');
        expect(menu).toBeTruthy();
        const items = menu.querySelectorAll('button.xrow');
        expect(items.length).toBeGreaterThan(0);
        for (const it of items) expect(it.getAttribute('tabindex')).toBe('-1');
        expect(document.activeElement).toBe(items[0]);

        // Open Feedback sheet from menu -> closes menu, focuses panel not textarea
        inst.openFb();
        await flush();
        const fbPanel = box.querySelector('.sh-panel[aria-label="Send feedback"]');
        expect(fbPanel).toBeTruthy();
        expect(fbPanel.getAttribute('tabindex')).toBe('-1');
        expect(fbPanel.style.outlineStyle).toBe('none');
        expect(document.activeElement).toBe(fbPanel);
        expect(document.activeElement).not.toBe(fbPanel.querySelector('textarea'));

        // Open About sheet -> closes Feedback sheet, focuses About panel
        inst.openAbout();
        await flush();
        expect(box.querySelector('.sh-panel[aria-label="Send feedback"]')).toBeNull();
        const aboutPanel = box.querySelector('.sh-panel[aria-label="About Apogee"]');
        expect(aboutPanel).toBeTruthy();
        expect(aboutPanel.getAttribute('tabindex')).toBe('-1');
        expect(aboutPanel.style.outlineStyle).toBe('none');
        expect(document.activeElement).toBe(aboutPanel);

        // Close About via real window Escape key
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await flush();
        expect(box.querySelector('.sh-panel')).toBeNull();

        preactRender(null, box);
        box.remove();
      }
    }

    expect(errSpy).not.toHaveBeenCalled();
  });
});
