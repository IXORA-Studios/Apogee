// Cadence motion for the "…" menu (Pearl drop) and the About / Feedback bottom sheets (slide + swipe-to-close).
// Mixed into Logic (logic.js): `this` is the app.
import { haptic, CUE_HAPTIC } from '../sound/engine';
import { crumb } from '../report';

const EASE_DROP = 'cubic-bezier(.45,.05,.35,1)';
const EASE_FAST = 'cubic-bezier(.4,0,.2,1)';
const NO_DRAG_SEL = 'input, textarea, button, a, [role="slider"], canvas';

export const MORE_SQUASH_FRAMES = [
  { offset: 0, transform: 'scaleY(1)' },
  { offset: .25, transform: 'scaleY(.84) translateY(2px)' },
  { offset: .55, transform: 'scaleY(1.05)' },
  { offset: 1, transform: 'scaleY(1)' },
];

/** Cadence Pearl drop keyframes from trigger rect T to menu final rect F */
export function buildPearlFrames(F, T) {
  const tf = (x, y, w, h) => `translate(${x - F.left}px, ${y - F.top}px) scale(${w / F.width}, ${h / F.height})`;
  const cx = T.left + T.width / 2;
  return [
    { offset: 0, transform: tf(T.left, T.top, T.width, T.height), borderRadius: '34%', opacity: 0 },
    { offset: .22, transform: tf(T.left + T.width * .12, T.top, T.width * .76, T.height * 1.9), borderRadius: '45% 45% 50% 50% / 30% 30% 70% 70%', opacity: 1 },
    { offset: .42, transform: tf(cx - 16, T.bottom + 30, 32, 36), borderRadius: '50% 50% 50% 50% / 45% 45% 55% 55%', opacity: 1 },
    { offset: .64, transform: tf(F.left - 6, F.top + 8, F.width + 12, F.height * .86), borderRadius: '12%', opacity: 1 },
    { offset: .82, transform: tf(F.left + 3, F.top - 2, F.width - 6, F.height * 1.02), borderRadius: '7%', opacity: 1 },
    { offset: 1, transform: 'none', borderRadius: '18px', opacity: 1 },
  ];
}

/** Whether a pointerdown on a sheet may begin a swipe-down-to-close gesture */
export function canStartSheetDrag(target, sheet, pointerType) {
  if (!target || !sheet) return false;
  const onHandle = !!(target.closest && target.closest('.sh-handle'));
  if (!onHandle && target.closest && target.closest(NO_DRAG_SEL)) return false;
  const onHead = onHandle || !!(target.closest && target.closest('.sh-head'));
  if (onHead) return true;
  if (pointerType === 'touch') return (sheet.scrollTop || 0) <= 0;
  return false;
}

/** Whether releasing a sheet drag should dismiss it (past 120 px, or flick > 0.6 px/ms past 40 px) */
export function shouldCloseOnRelease(dy, dtMs) {
  return dy > 120 || (dtMs > 0 && dy / dtMs > 0.6 && dy > 40);
}

/** Attach passive pointer-event swipe-to-close listeners to a sheet panel */
export function attachSheetDrag(sheet, getScrim, onClose, motionOn) {
  let drag = null;
  const syncTop = () => {
    const atTop = (sheet.scrollTop || 0) <= 0;
    if (sheet.hasAttribute('data-top') !== atTop) sheet.toggleAttribute('data-top', atTop);
  };
  syncTop();

  const springBack = () => {
    const sc = getScrim();
    sheet.style.transition = '';
    if (sc) sc.style.transition = '';
    void sheet.offsetWidth;
    sheet.style.transform = '';
    if (sc) sc.style.opacity = '';
  };

  const cancelDrag = (clearStyles = true) => {
    const d = drag;
    drag = null;
    if (!d || !d.active) return;
    try { sheet.releasePointerCapture(d.id); } catch (err) { /* ignore */ }
    if (clearStyles) springBack();
  };

  const onDown = e => {
    if (e.button && e.button !== 0) return;
    if (sheet.classList.contains('closing')) return;
    if (!canStartSheetDrag(e.target, sheet, e.pointerType)) return;
    const onHead = !!(e.target && e.target.closest && (e.target.closest('.sh-handle') || e.target.closest('.sh-head')));
    drag = { id: e.pointerId, y0: e.clientY, t0: performance.now(), active: false, dy: 0, onHead };
  };

  const onMove = e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (sheet.classList.contains('closing')) { cancelDrag(true); return; }
    const dy = e.clientY - drag.y0;
    if (!drag.active) {
      if (dy <= -8) { drag = null; return; }
      if (dy < 8) return;
      if (!drag.onHead && (sheet.scrollTop || 0) > 0) { drag = null; return; }
      drag.active = true;
      try { sheet.setPointerCapture(e.pointerId); } catch (err) { /* synthetic event */ }
      sheet.style.transition = 'none';
      const sc = getScrim();
      if (sc) sc.style.transition = 'none';
    }
    const y = Math.max(0, dy);
    drag.dy = y;
    sheet.style.transform = `translate(-50%, ${y}px)`;
    const sc = getScrim();
    if (sc) {
      const h = sheet.offsetHeight || sheet.getBoundingClientRect().height || 1;
      sc.style.opacity = String(Math.max(0, Math.min(1, 1 - y / h)));
    }
  };

  const onEnd = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    if (!d.active) return;
    try { sheet.releasePointerCapture(d.id); } catch (err) { /* ignore */ }
    if (sheet.classList.contains('closing')) { springBack(); return; }
    if (e.type === 'pointercancel') { springBack(); return; }
    const dt = Math.max(1, performance.now() - d.t0);
    if (shouldCloseOnRelease(d.dy, dt)) {
      haptic(CUE_HAPTIC.tick);
      onClose();
    } else {
      springBack();
      if (motionOn && !motionOn()) {
        // reduced motion snaps back immediately via 1 ms transition
      }
    }
  };

  sheet.addEventListener('scroll', syncTop, { passive: true });
  sheet.addEventListener('pointerdown', onDown, { passive: true });
  sheet.addEventListener('pointermove', onMove, { passive: true });
  sheet.addEventListener('pointerup', onEnd, { passive: true });
  sheet.addEventListener('pointercancel', onEnd, { passive: true });
  const detach = () => {
    drag = null;
    sheet.removeEventListener('scroll', syncTop);
    sheet.removeEventListener('pointerdown', onDown);
    sheet.removeEventListener('pointermove', onMove);
    sheet.removeEventListener('pointerup', onEnd);
    sheet.removeEventListener('pointercancel', onEnd);
  };
  detach.cancel = cancelDrag;
  return detach;
}

function makePearl(F) {
  const el = document.createElement('div');
  el.className = 'xpearl';
  el.setAttribute('aria-hidden', 'true');
  el.style.left = F.left + 'px';
  el.style.top = F.top + 'px';
  el.style.width = F.width + 'px';
  el.style.height = F.height + 'px';
  el.appendChild(document.createElement('i'));
  return el;
}

function visibleMenuChildren(menu) {
  return Array.from(menu.children).filter(el => {
    try { return getComputedStyle(el).display !== 'none'; } catch (e) { return true; }
  });
}

const MENU_ITEM_SEL = '[role="menuitemradio"], [role="menuitem"], button';
const FOCUSABLE_SEL = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function isVisibleEl(el) {
  if (!el || el.disabled || el.hasAttribute('disabled') || el.getAttribute('aria-hidden') === 'true') return false;
  try {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
  } catch (e) {}
  return true;
}

function visibleMenuItems(menu) {
  if (!menu) return [];
  return Array.from(menu.querySelectorAll(MENU_ITEM_SEL)).filter(isVisibleEl);
}

function firstMenuItem(menu) {
  return visibleMenuItems(menu)[0] || null;
}

function focusableIn(container) {
  if (!container) return [];
  return Array.from(container.querySelectorAll(FOCUSABLE_SEL)).filter(isVisibleEl);
}

/** True only if focus is still inside the closing surface or fell to the page body. */
function canRestoreFocus(container) {
  const act = document.activeElement;
  if (!act || act === document.body || act === document.documentElement) return true;
  return !!(container && container.contains(act));
}

function attachSheetTrap(panel) {
  const onKey = e => {
    if (e.key !== 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!panel.isConnected) return;
    const cur = document.activeElement;
    const curDialog = cur && cur.closest ? cur.closest('[role="dialog"], [role="alertdialog"], dialog') : null;
    if (curDialog && curDialog !== panel) return;
    const targetDialog = e.target && e.target.closest ? e.target.closest('[role="dialog"], [role="alertdialog"], dialog') : null;
    if (targetDialog && targetDialog !== panel) return;
    const items = focusableIn(panel);
    if (!items.length) {
      e.preventDefault();
      try { panel.focus({ preventScroll: true }); } catch (err) {}
      return;
    }
    const first = items[0], last = items[items.length - 1];
    if (!panel.contains(cur) || cur === panel) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus({ preventScroll: true });
      return;
    }
    if (e.shiftKey && cur === first) {
      e.preventDefault();
      last.focus({ preventScroll: true });
    } else if (!e.shiftKey && cur === last) {
      e.preventDefault();
      first.focus({ preventScroll: true });
    }
  };
  document.addEventListener('keydown', onKey, true);
  return () => document.removeEventListener('keydown', onKey, true);
}

export default {
  _mClearTimers() {
    if (this._mTimers) { this._mTimers.forEach(t => clearTimeout(t)); this._mTimers.length = 0; }
    else this._mTimers = [];
  },
  _mAddTimer(fn, ms) {
    if (!this._mTimers) this._mTimers = [];
    const id = setTimeout(fn, ms);
    this._mTimers.push(id);
    return id;
  },
  _mRemovePearl() {
    if (this._mPearl) { try { this._mPearl.remove(); } catch (e) {} this._mPearl = null; }
    if (this.rootEl) this.rootEl.querySelectorAll('.xpearl').forEach(n => n.remove());
  },
  _mCancelAnims() {
    if (this._mAnims) {
      this._mAnims.forEach(a => { try { a.cancel(); } catch (e) {} });
      this._mAnims.length = 0;
    } else this._mAnims = [];
  },
  _mDetachOff() {
    if (this._mOff) { document.removeEventListener('pointerdown', this._mOff, true); this._mOff = null; }
    if (this._mKey) { document.removeEventListener('keydown', this._mKey, true); this._mKey = null; }
  },

  toggleMore(e) {
    if (this.state.more) this.closeMore();
    else this.openMore(!!(e && e.detail === 0));
  },

  openMore(byKey = false) {
    const tok = (this._mTok = (this._mTok || 0) + 1);
    this._mClearTimers();
    this._mCancelAnims();
    this._mRemovePearl();
    this._mDetachOff();
    this._mPhase = 'opening';

    const off = ev => {
      if (ev.target && ev.target.closest && ev.target.closest('.xmenu, .xmore')) return;
      this.closeMore();
    };
    this._mAddTimer(() => {
      if (tok !== this._mTok || !this.state.more) return;
      this._mOff = off;
      document.addEventListener('pointerdown', off, true);
    }, 0);

    const onMenuKey = e => {
      if (!this.state.more || this.state.moreClosing) return;
      const menu = this.menuEl;
      if (!menu || !menu.isConnected) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Tab') {
        this.closeMore({ returnFocus: false });
        return;
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
      const items = visibleMenuItems(menu);
      if (!items.length) return;
      e.preventDefault();
      const idx = items.indexOf(document.activeElement);
      let next = 0;
      if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = items.length - 1;
      else if (e.key === 'ArrowDown') next = idx < 0 ? 0 : (idx + 1) % items.length;
      else if (e.key === 'ArrowUp') next = idx < 0 ? items.length - 1 : (idx - 1 + items.length) % items.length;
      items[next].focus({ preventScroll: true });
    };
    this._mKey = onMenuKey;
    document.addEventListener('keydown', onMenuKey, true);

    const moves = this.motionOn();
    this.setState({ more: true, moreIn: !moves, moreClosing: false }, () => {
      if (tok !== this._mTok) return;
      const menu = this.menuEl, btn = this.moreBtnEl;
      if (!menu) return;
      menu.removeAttribute('data-busy');
      if (byKey) {
        const first = firstMenuItem(menu);
        first && first.focus({ preventScroll: true });
      }
      if (!moves || !menu.animate) {
        this._mPhase = 'open';
        return;
      }
      const F = menu.getBoundingClientRect();
      const T = btn ? btn.getBoundingClientRect() : F;
      if (!F.width || !F.height) {
        this.setState({ moreIn: true });
        this._mPhase = 'open';
        return;
      }

      // scrim transitions 0 -> 1 over .4s ease
      void menu.offsetWidth;
      requestAnimationFrame(() => { if (tok === this._mTok && this.state.more) this.setState({ moreIn: true }); });

      const pearl = makePearl(F);
      menu.parentNode.insertBefore(pearl, menu);
      this._mPearl = pearl;

      const aDrop = pearl.animate(buildPearlFrames(F, T), { duration: 820, easing: EASE_DROP, fill: 'both' });
      const aFade = pearl.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, delay: 760, fill: 'forwards' });
      const aBtn = btn && btn.animate ? btn.animate(MORE_SQUASH_FRAMES, { duration: 520, easing: EASE_FAST }) : null;
      const aMenu = menu.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 600, easing: EASE_FAST, fill: 'both' });
      const rows = visibleMenuChildren(menu);
      const aRows = rows.map((el, i) => el.animate(
        [
          { opacity: 0, transform: 'translateY(6px)', pointerEvents: 'none' },
          { opacity: 1, transform: 'none', pointerEvents: 'auto' },
        ],
        { duration: 260, delay: 620 + Math.min(i, 8) * 35, easing: EASE_FAST, fill: 'both' }
      ));
      const all = [aDrop, aFade, ...(aBtn ? [aBtn] : []), aMenu, ...aRows];
      this._mAnims = all;
      this._mRowAnims = aRows;
      const lastEnd = Math.max(980, rows.length ? 620 + Math.min(rows.length - 1, 8) * 35 + 260 : 980);

      // Remove pearl body once its fade-out finishes (980 ms), so nothing runs while open
      aFade.finished.then(() => {
        if (tok === this._mTok && this._mPhase === 'opening') this._mRemovePearl();
      }, () => {});

      const finishOpen = () => {
        if (tok !== this._mTok || this._mPhase !== 'opening') return;
        this._mPhase = 'open';
        this._mRowAnims = null;
        this._mRemovePearl();
        this._mCancelAnims();
      };
      Promise.allSettled(all.map(a => a.finished)).then(finishOpen);
      this._mAddTimer(finishOpen, lastEnd + 80);
    });
  },

  closeMore(opts = {}) {
    const returnFocus = opts.returnFocus !== false;
    if (!this.state.more) return;
    this._mDetachOff();
    const menu = this.menuEl, btn = this.moreBtnEl;
    if (menu) menu.setAttribute('data-busy', '');
    const hadFocus = !!(returnFocus && menu && menu.contains(document.activeElement));

    if (!this.motionOn() || !menu || !menu.animate) {
      this._mTok = (this._mTok || 0) + 1;
      this._mClearTimers();
      this._mCancelAnims();
      this._mRowAnims = null;
      this._mRemovePearl();
      this._mPhase = 'idle';
      const shouldRestore = hadFocus && canRestoreFocus(menu);
      this.setState({ more: false, moreIn: false, moreClosing: false }, () => {
        if (shouldRestore && canRestoreFocus(menu) && !this.state.about && !this.state.fb && btn && btn.isConnected) {
          btn.focus({ preventScroll: true });
        }
      });
      return;
    }

    const tok = (this._mTok = (this._mTok || 0) + 1);
    this._mClearTimers();
    const wasOpening = this._mPhase === 'opening' && this._mPearl && this._mPearl.isConnected && this._mAnims && this._mAnims.length > 0;
    this._mPhase = 'closing';
    this.setState({ more: false, moreIn: false, moreClosing: true });

    let finished = false;
    const done = () => {
      if (finished || tok !== this._mTok) return;
      finished = true;
      this._mClearTimers();
      this._mCancelAnims();
      this._mRowAnims = null;
      this._mRemovePearl();
      this._mPhase = 'idle';
      const curMenu = this.menuEl;
      const refocus = returnFocus && (hadFocus || !!(curMenu && curMenu.contains(document.activeElement))) && canRestoreFocus(curMenu) && !this.state.about && !this.state.fb;
      this.setState({ moreClosing: false }, () => {
        if (refocus && canRestoreFocus(curMenu) && !this.state.about && !this.state.fb && btn && btn.isConnected) {
          btn.focus({ preventScroll: true });
        }
      });
    };

    if (wasOpening) {
      // Strip animated pointerEvents so .xmenu[data-busy]>* keeps rows inert while reversing
      if (this._mRowAnims) {
        this._mRowAnims.forEach(a => {
          try {
            if (a.effect && a.effect.setKeyframes) {
              a.effect.setKeyframes([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }]);
            }
          } catch (e) {}
        });
        this._mRowAnims = null;
      }
      let maxCur = 0;
      this._mAnims.forEach(a => {
        try {
          const ct = Number(a.currentTime) || 0;
          if (ct > maxCur) maxCur = ct;
          a.playbackRate = -1.8;
        } catch (e) {}
      });
      Promise.allSettled(this._mAnims.map(a => a.finished)).then(done);
      this._mAddTimer(done, Math.ceil(maxCur / 1.8) + 120);
      return;
    }

    this._mCancelAnims();
    this._mRemovePearl();
    const F = menu.getBoundingClientRect();
    const T = btn ? btn.getBoundingClientRect() : F;
    if (!F.width || !F.height) { done(); return; }

    const pearl = makePearl(F);
    menu.parentNode.insertBefore(pearl, menu);
    this._mPearl = pearl;

    const rows = visibleMenuChildren(menu);
    const totalEnd = Math.max(980, rows.length ? 620 + Math.min(rows.length - 1, 8) * 35 + 260 : 980);
    const rev = (el, frames, dur, delay, easing, fill = 'both') => {
      const a = el.animate(frames, {
        duration: dur,
        delay: Math.max(0, totalEnd - (delay + dur)),
        easing,
        direction: 'reverse',
        fill,
      });
      a.playbackRate = 1.8;
      return a;
    };

    const aDrop = rev(pearl, buildPearlFrames(F, T), 820, 0, EASE_DROP, 'both');
    const aFade = rev(pearl, [{ opacity: 1 }, { opacity: 0 }], 220, 760, 'linear', 'backwards');
    const aMenu = rev(menu, [{ opacity: 0 }, { opacity: 1 }], 260, 600, EASE_FAST, 'both');
    const aRows = rows.map((el, i) => rev(
      el,
      [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
      260,
      620 + Math.min(i, 8) * 35,
      EASE_FAST,
      'both'
    ));
    const aBtn = btn && btn.animate ? rev(btn, MORE_SQUASH_FRAMES, 520, 0, EASE_FAST, 'none') : null;
    this._mAnims = [aDrop, aFade, aMenu, ...aRows, ...(aBtn ? [aBtn] : [])];

    Promise.allSettled(this._mAnims.map(a => a.finished)).then(done);
    this._mAddTimer(done, Math.ceil(totalEnd / 1.8) + 120);
  },

  // ---------- Bottom sheets (About and Feedback): Cadence slide + swipe-to-close ----------
  _shInit() {
    if (!this._shTok) {
      this._shTok = { about: 0, fb: 0 };
      this._shTimers = { about: 0, fb: 0 };
      this._shFocus = { about: null, fb: null };
      this._shEl = { about: null, fb: null };
      this._shScrim = { about: null, fb: null };
      this._shDragOff = { about: null, fb: null };
      this._shTransOff = { about: null, fb: null };
      this._shTrapOff = { about: null, fb: null };
      this._shRefFns = {};
      this._shScrimFns = {};
    }
  },

  sheetPanelRef(kind) {
    this._shInit();
    return this._shRefFns[kind] || (this._shRefFns[kind] = n => {
      if (n === this._shEl[kind]) return;
      if (this._shDragOff[kind]) { this._shDragOff[kind](); this._shDragOff[kind] = null; }
      if (!n) {
        if (this._shTransOff[kind]) { this._shTransOff[kind](); this._shTransOff[kind] = null; }
        if (this._shTrapOff[kind]) { this._shTrapOff[kind](); this._shTrapOff[kind] = null; }
      }
      this._shEl[kind] = n;
      if (n) {
        this._shDragOff[kind] = attachSheetDrag(
          n,
          () => this._shScrim[kind],
          () => this._closePanel(kind, true),
          () => this.motionOn()
        );
      }
    });
  },

  sheetScrimRef(kind) {
    this._shInit();
    return this._shScrimFns[kind] || (this._shScrimFns[kind] = n => { this._shScrim[kind] = n; });
  },

  _openPanel(kind, extra = {}) {
    this._shInit();
    const other = kind === 'about' ? 'fb' : 'about';
    const act = document.activeElement;
    const fromMenu = !!(act && this.menuEl && this.menuEl.contains(act));
    const fromOther = !!(act && this._shEl[other] && this._shEl[other].contains(act));
    const fromSelf = !!(act && this._shEl[kind] && this._shEl[kind].contains(act));
    const wasClosing = !!(this.state[kind + 'Closing'] && this._shEl[kind] && this._shEl[kind].isConnected);
    if (!fromSelf && !(wasClosing && (!act || act === document.body || act === document.documentElement))) {
      this._shFocus[kind] = fromMenu
        ? (this.moreBtnEl || null)
        : fromOther
          ? (this._shFocus[other] || this.moreBtnEl || null)
          : (act && act !== document.body && act !== document.documentElement ? act : null);
    }

    // Opening one sheet closes the other without letting it steal focus back
    if (this.state[other] || this.state[other + 'Closing']) {
      this._shFocus[other] = null;
      if (this.state[other]) this._closePanel(other, false);
    }

    // Run menu close and sheet open simultaneously when opened from inside the menu
    if (this.state.more) this.closeMore({ returnFocus: false });

    const tok = ++this._shTok[kind];
    clearTimeout(this._shTimers[kind]);
    if (this._shTransOff[kind]) { this._shTransOff[kind](); this._shTransOff[kind] = null; }
    if (this._shTrapOff[kind]) { this._shTrapOff[kind](); this._shTrapOff[kind] = null; }
    if (this._shDragOff[kind] && this._shDragOff[kind].cancel) this._shDragOff[kind].cancel(false);

    const el = this._shEl[kind], sc = this._shScrim[kind];
    if (el) { el.style.transition = ''; el.style.transform = ''; }
    if (sc) { sc.style.transition = ''; sc.style.opacity = ''; }

    const mountFocusAndTrap = panel => {
      if (!panel) return;
      if (!panel.hasAttribute('tabindex')) panel.setAttribute('tabindex', '-1');
      try { panel.focus({ preventScroll: true }); } catch (e) {}
      if (this._shTrapOff[kind]) this._shTrapOff[kind]();
      this._shTrapOff[kind] = attachSheetTrap(panel);
    };

    const moves = this.motionOn();
    if (!moves) {
      if (el) el.removeAttribute('data-busy');
      this.setState({ [kind]: true, [kind + 'In']: true, [kind + 'Closing']: false, ...extra }, () => {
        if (tok !== this._shTok[kind]) return;
        const panel = this._shEl[kind];
        if (panel) panel.removeAttribute('data-busy');
        mountFocusAndTrap(panel);
      });
      return;
    }

    // Panel stays clickable so taps never fall through to the scrim; only its children are inert for 200 ms.
    const armBusy = panel => {
      if (!panel) return;
      panel.setAttribute('data-busy', '');
      clearTimeout(this._shTimers[kind]);
      this._shTimers[kind] = setTimeout(() => {
        if (tok !== this._shTok[kind] || !this.state[kind]) return;
        const p = this._shEl[kind];
        if (p) p.removeAttribute('data-busy');
      }, 200);
    };

    if (wasClosing) {
      if (el) el.setAttribute('data-busy', '');
      this.setState({ [kind]: true, [kind + 'In']: true, [kind + 'Closing']: false, ...extra }, () => {
        if (tok !== this._shTok[kind]) return;
        const panel = this._shEl[kind];
        armBusy(panel);
        mountFocusAndTrap(panel);
      });
      return;
    }

    this.setState({ [kind]: true, [kind + 'In']: false, [kind + 'Closing']: false, ...extra }, () => {
      if (tok !== this._shTok[kind]) return;
      const panel = this._shEl[kind];
      if (panel) {
        armBusy(panel);
        void panel.offsetHeight;
        mountFocusAndTrap(panel);
      }
      requestAnimationFrame(() => {
        if (tok !== this._shTok[kind] || !this.state[kind]) return;
        this.setState({ [kind + 'In']: true });
      });
    });
  },

  _closePanel(kind, fromDrag = false) {
    this._shInit();
    if (!this.state[kind]) return;
    const tok = ++this._shTok[kind];
    clearTimeout(this._shTimers[kind]);
    if (this._shTransOff[kind]) { this._shTransOff[kind](); this._shTransOff[kind] = null; }
    if (this._shTrapOff[kind]) { this._shTrapOff[kind](); this._shTrapOff[kind] = null; }
    if (this._shDragOff[kind] && this._shDragOff[kind].cancel) this._shDragOff[kind].cancel(false);

    const el = this._shEl[kind], sc = this._shScrim[kind];
    const restoreFocus = () => {
      const f = this._shFocus[kind];
      this._shFocus[kind] = null;
      if (!canRestoreFocus(el) || this.state.about || this.state.fb) return;
      if (f && f.isConnected && f.focus) { try { f.focus({ preventScroll: true }); } catch (e) {} }
    };

    if (!this.motionOn()) {
      const shouldRestore = canRestoreFocus(el);
      if (el) { el.style.transition = ''; el.style.transform = ''; el.removeAttribute('data-busy'); }
      if (sc) { sc.style.transition = ''; sc.style.opacity = ''; }
      this.setState({ [kind]: false, [kind + 'In']: false, [kind + 'Closing']: false }, () => {
        if (shouldRestore) restoreFocus();
      });
      return;
    }

    if (el) el.setAttribute('data-busy', '');

    this.setState({ [kind]: false, [kind + 'In']: false, [kind + 'Closing']: true }, () => {
      if (tok !== this._shTok[kind]) return;
      if (el && (fromDrag || el.style.transform || el.style.transition)) {
        el.style.transition = '';
        if (sc) sc.style.transition = '';
        void el.offsetWidth;
        el.style.transform = '';
        if (sc) sc.style.opacity = '';
      }
    });

    let doneCalled = false;
    let panelDone = !el, scrimDone = !sc;
    const removeTrans = () => {
      if (el) el.removeEventListener('transitionend', onPanelEnd);
      if (sc) sc.removeEventListener('transitionend', onScrimEnd);
    };
    const finish = () => {
      if (doneCalled) return;
      doneCalled = true;
      clearTimeout(this._shTimers[kind]);
      removeTrans();
      if (this._shTransOff[kind] === removeTrans) this._shTransOff[kind] = null;
      if (tok !== this._shTok[kind]) return;
      const shouldRestore = canRestoreFocus(el);
      this.setState({ [kind + 'Closing']: false }, () => {
        if (shouldRestore) restoreFocus();
      });
    };
    const onPanelEnd = e => {
      if (e.target === el && e.propertyName === 'transform') { panelDone = true; if (scrimDone) finish(); }
    };
    const onScrimEnd = e => {
      if (e.target === sc && e.propertyName === 'opacity') { scrimDone = true; if (panelDone) finish(); }
    };
    if (el) el.addEventListener('transitionend', onPanelEnd);
    if (sc) sc.addEventListener('transitionend', onScrimEnd);
    this._shTransOff[kind] = removeTrans;
    this._shTimers[kind] = setTimeout(finish, 460);
  },

  openAbout() { this._openPanel('about'); },
  closeAbout() { this._closePanel('about', false); },
  openFb() { this._openPanel('fb', { fbDone: '', fbSent: false }); crumb('note', 'feedback opened'); },
  closeFb() { this._closePanel('fb', false); },

  cleanupMotion() {
    this._mTok = (this._mTok || 0) + 1;
    this._mClearTimers();
    this._mCancelAnims();
    this._mRowAnims = null;
    this._mRemovePearl();
    this._mDetachOff();
    if (this._shTok) {
      for (const k of ['about', 'fb']) {
        this._shTok[k]++;
        clearTimeout(this._shTimers[k]);
        if (this._shTransOff[k]) { this._shTransOff[k](); this._shTransOff[k] = null; }
        if (this._shTrapOff[k]) { this._shTrapOff[k](); this._shTrapOff[k] = null; }
        if (this._shDragOff[k]) { this._shDragOff[k](); this._shDragOff[k] = null; }
      }
    }
  },
};
