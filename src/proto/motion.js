// The "…" menu and the windows it opens. All of it is one piece of glass that hangs from the "…" key (plate.js): the key pours out
// the menu; a pressed row turns the menu into its window, its own words becoming the title; Back turns it into the menu again; closing
// pours whatever is there back into the key. Mixed into Logic (logic.js): `this` is the app.
// state: more (the menu is there), win ('snd' | 'fb' | 'about'), winBack (it came from the menu), winGo ('in' | 'back' while it turns),
// moreIn (the page behind is dimmed), moreClosing (going back into the key).
import { haptic, CUE_HAPTIC } from '../sound/engine';
import { crumb } from '../report';
import { pour, pourBack, turnBack, morph, spring } from './plate.js';

const NO_DRAG_SEL = 'input, textarea, button, a, [role="slider"], canvas';

/** Whether a pointerdown on a window may begin the gesture that closes it: its head and lower edge always, its text with a finger where it can't scroll that way. */
export function canStartDrag(target, glass, pointerType) {
  if (!target || !target.closest || !glass) return false;
  if (target.closest('.xwf')) return true;
  if (target.closest(NO_DRAG_SEL)) return false;
  return !!target.closest('.xwh') || pointerType === 'touch';
}

/** Whether letting go closes the window: moved more than 110 px, or flicked (0.6 px/ms) more than 36 px. Up or down. */
export function shouldCloseOnRelease(dy, dtMs) { const d = Math.abs(dy); return d > 110 || (dtMs > 0 && d / dtMs > .6 && d > 36); }

/** Push a window's lower edge up (or pull its head down) and let go: it goes back into its key. */
export function attachDrag(glass, { win, scrim, onClose }) {
  let d = null; const body = () => glass.querySelector('.xwb');
  const ends = () => { const b = body(); if (!b) return; const top = b.scrollTop <= 1, end = b.scrollTop + b.clientHeight >= b.scrollHeight - 1; b.toggleAttribute('data-top', top); b.toggleAttribute('data-end', end); glass.toggleAttribute('data-more', !end); };
  const clear = () => { glass.removeAttribute('data-drag'); glass.style.cssText = ''; const s = scrim(); if (s) s.style.opacity = ''; };
  const settle = () => { const s = glass.style; s.transition = 'height .34s cubic-bezier(.3,1.25,.5,1),transform .34s cubic-bezier(.3,1.25,.5,1)'; s.height = d0.h + 'px'; s.transform = 'none'; const sc = scrim(); if (sc) sc.style.opacity = ''; clearTimeout(timer); timer = setTimeout(clear, 360); };
  let d0 = { h: 0 }, timer = 0;
  const cancel = () => { d = null; clearTimeout(timer); if (glass.hasAttribute('data-drag')) clear(); };
  const down = e => { if ((e.button && e.button !== 0) || !win() || !canStartDrag(e.target, glass, e.pointerType)) return; const edge = !!e.target.closest('.xwf, .xwh'); d = { id: e.pointerId, y0: e.clientY, t0: performance.now(), on: false, dy: 0, edge }; };
  const move = e => {
    if (!d || e.pointerId !== d.id) return; if (!win()) { cancel(); return; } const dy = e.clientY - d.y0;
    if (!d.on) {
      if (Math.abs(dy) < 8) return; const b = body(); if (!d.edge && b && !(dy < 0 ? b.hasAttribute('data-end') : b.hasAttribute('data-top'))) { d = null; return; }
      d.on = true; clearTimeout(timer); d0 = { h: glass.offsetHeight }; glass.setAttribute('data-drag', ''); glass.style.transition = 'none'; try { glass.setPointerCapture(e.pointerId); } catch (err) { /* synthetic event */ }
    }
    d.dy = dy; const s = glass.style, h = d0.h || 1; s.height = (dy < 0 ? Math.max(72, h + dy) : h) + 'px'; s.transform = dy > 0 ? `translateY(${dy}px)` : 'none';
    const sc = scrim(); if (sc) sc.style.opacity = String(Math.max(0, 1 - Math.abs(dy) / h));
  };
  const up = e => {
    if (!d || e.pointerId !== d.id) return; const g = d; d = null; if (!g.on) return; try { glass.releasePointerCapture(g.id); } catch (err) { /* ignore */ }
    if (e.type !== 'pointercancel' && win() && shouldCloseOnRelease(g.dy, Math.max(1, performance.now() - g.t0))) { haptic(CUE_HAPTIC.tick); onClose(); } else settle();
  };
  const L = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up]]; for (const [t, f] of L) glass.addEventListener(t, f, { passive: true });
  glass.addEventListener('scroll', ends, { capture: true, passive: true });
  const off = () => { d = null; clearTimeout(timer); for (const [t, f] of L) glass.removeEventListener(t, f); glass.removeEventListener('scroll', ends, { capture: true }); };
  off.cancel = cancel; off.ends = ends; return off;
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

/** Keeps Tab inside a window, unless another window lies over it. */
export function attachTrap(panel) {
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
  _mClearTimers() { if (this._mTimers) this._mTimers.forEach(t => clearTimeout(t)); this._mTimers = []; },
  _mAddTimer(fn, ms) { const id = setTimeout(fn, ms); (this._mTimers || (this._mTimers = [])).push(id); return id; },
  _mRemovePearl() { if (this.rootEl) this.rootEl.querySelectorAll('.xpearl').forEach(n => n.remove()); },
  _mCancelAnims() { (this._mAnims || []).forEach(a => { try { a.cancel(); } catch (e) { /* fine */ } }); this._mAnims = []; },
  _mDetachOff() {
    if (this._mOff) { document.removeEventListener('pointerdown', this._mOff, true); this._mOff = null; }
    if (this._mKey) { document.removeEventListener('keydown', this._mKey, true); this._mKey = null; }
  },
  _mStopTurn() { if (this._mTurn) { this._mTurn.sp.stop(); this._mTurn.m.end(); this._mTurn = null; } },
  _mUntrap() { if (this._mTrap) { this._mTrap(); this._mTrap = null; } },
  // stops whatever the glass is doing, where it stands; a number that tells a late callback it is late
  _mFresh() { this._mClearTimers(); this._mCancelAnims(); this._mRemovePearl(); this._mDetachOff(); this._mPour = null; if (this._mDrag && !this.state.moreClosing) this._mDrag.cancel(); return (this._mTok = (this._mTok || 0) + 1); },

  plateRef(n) {
    if (n === this.plateEl) return; if (this._mDrag) { this._mDrag(); this._mDrag = null; } this.plateEl = n;
    if (n) this._mDrag = attachDrag(n, { win: () => !!this.state.win && !this.state.winGo && !this.state.moreClosing, scrim: () => this.rootEl && this.rootEl.querySelector('.xmenu-scrim'), onClose: () => this.closeMore() });
  },
  /** what the glass shows now, top to bottom */
  _mParts() { const w = this.state.win && this.winEl, m = this.menuEl; return w ? [w.querySelector('.xwh'), ...w.querySelectorAll('.xwb>*')].filter(Boolean).slice(0, 12) : m ? visibleMenuChildren(m) : []; },

  toggleMore(e) {
    if (this.state.more || (this.state.win && !this.state.moreClosing)) this.closeMore();
    else this.openMore(!!(e && e.detail === 0));
  },

  openMore(byKey = false) {
    const tok = this._mFresh(), moves = this.motionOn(); this._mStopTurn(); this._mUntrap();
    this._mFocus = null;
    this.setState({ more: true, moreIn: !moves, moreClosing: false, win: null, winGo: '', winBack: false }, () => {
      if (tok !== this._mTok || !this.menuEl) return;
      this._mListen(tok);
      this.menuEl.removeAttribute('data-busy');
      if (byKey) { const f = firstMenuItem(this.menuEl); f && f.focus({ preventScroll: true }); }
      if (moves) this._mPourOut(tok);
    });
  },
  // the drop, and the page behind dims
  _mPourOut(tok) {
    const glass = this.plateEl || this.menuEl; void glass.offsetWidth;
    requestAnimationFrame(() => { if (tok === this._mTok && (this.state.more || this.state.win)) this.setState({ moreIn: true }); });
    const P = glass.animate ? pour(glass, this.moreBtnEl, this._mParts()) : null; if (!P) { this.setState({ moreIn: true }); return; }
    this._mPour = P; this._mAnims = P.all;
    // the drop's body goes as soon as it has faded, so nothing runs while the menu is open
    P.fade.finished.then(() => { if (tok === this._mTok) this._mRemovePearl(); }, () => {});
    const done = () => { if (tok !== this._mTok || this._mPour !== P) return; this._mPour = null; this._mRemovePearl(); this._mCancelAnims(); };
    Promise.allSettled(P.all.map(a => a.finished)).then(done); this._mAddTimer(done, P.end + 80);
  },
  // the menu closes with a press anywhere else, and arrow keys walk through it
  _mListen(tok) {
    this._mAddTimer(() => {
      if (tok !== this._mTok || !this.state.more) return;
      this._mOff = ev => { if (ev.target && ev.target.closest && ev.target.closest('.xplate, .xmenu, .xmore')) return; this.closeMore(); };
      document.addEventListener('pointerdown', this._mOff, true);
    }, 0);
    this._mKey = e => {
      if (!this.state.more || this.state.moreClosing) return;
      const menu = this.menuEl;
      if (!menu || !menu.isConnected || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Tab') { this.closeMore({ returnFocus: false }); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
      const items = visibleMenuItems(menu); if (!items.length) return;
      e.preventDefault(); const idx = items.indexOf(document.activeElement), n = items.length;
      items[e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : e.key === 'ArrowDown' ? (idx < 0 ? 0 : (idx + 1) % n) : (idx < 0 ? n - 1 : (idx - 1 + n) % n)].focus({ preventScroll: true });
    };
    document.addEventListener('keydown', this._mKey, true);
  },

  /** Closes whatever hangs from the key: menu or window, open, still opening or half way between the two. */
  closeMore(opts = {}) {
    const st = this.state; if (!(st.more || st.win) || st.moreClosing) return;
    const glass = this.plateEl || this.menuEl, btn = this.moreBtnEl, inside = () => !!(glass && glass.contains(document.activeElement)), back = opts.returnFocus !== false && (inside() || (!!st.win && canRestoreFocus(glass)));
    const P = this._mPour, moves = this.motionOn() && glass && glass.animate, home = this._mFocus && this._mFocus.isConnected ? this._mFocus : btn; this._mUntrap(); this._mDetachOff();
    for (const el of [this.menuEl, this.winEl]) if (el) el.setAttribute('data-busy', '');
    const gone = { more: false, moreIn: false, moreClosing: false, win: null, winGo: '', winBack: false };
    const refocus = () => { if (back && canRestoreFocus(glass) && home && home.isConnected) { try { home.focus({ preventScroll: true }); } catch (e) { /* fine */ } } };
    if (!moves) { this._mFresh(); this._mStopTurn(); if (this._mDrag) this._mDrag.cancel(); const f = back && canRestoreFocus(glass); this.setState(gone, () => { if (f) refocus(); }); return; }
    let tok, over = false, end;
    const done = () => { if (over || tok !== this._mTok) return; over = true; const f = back && canRestoreFocus(glass); this._mFresh(); this._mStopTurn(); if (this._mDrag) this._mDrag.cancel(); this.setState(gone, () => { if (f) refocus(); }); };
    if (P && P.pearl.isConnected) {   // still pouring out: the same film, backwards
      this._mClearTimers(); tok = this._mTok = (this._mTok || 0) + 1; this._mPour = null; end = turnBack(P); Promise.allSettled(P.all.map(a => a.finished)).then(done);
    } else {
      if (this._mTurn) this._mTurn.sp.stop(); tok = this._mFresh(); const Q = pourBack(glass, btn, this._mParts()); if (!Q) { done(); return; }
      this._mAnims = Q.all; end = Q.end; Promise.allSettled(Q.all.map(a => a.finished)).then(done);
    }
    this.setState({ more: false, moreIn: false, moreClosing: true }); this._mAddTimer(done, Math.ceil(end) + 120);
  },

  // ---------- the windows: Sound, Send feedback, About & sources ----------
  winRef(n) { this.winEl = n; if (n && this._mDrag) this._mDrag.ends(); },

  /** Opens a window. From the menu, the glass turns into it; from anywhere else (search), it pours out of the "…" key, where it can be found next time. */
  openWin(kind, extra = {}) {
    const st = this.state, moves = this.motionOn(), glass = this.plateEl, act = document.activeElement;
    if (st.win === kind && !st.moreClosing) { if (st.winGo === 'back') this._mTurnTo(1); return; }
    const row = st.more && !st.moreClosing && this.menuEl ? this.menuEl.querySelector(`[data-win="${kind}"]`) : null;
    if (!row && !(st.win || st.moreClosing)) this._mFocus = act && act !== document.body && act !== document.documentElement ? act : null;
    const from = row ? null : { win: kind, winBack: false, winGo: '', more: false, moreClosing: false, ...extra };
    if (!row || !moves || !glass || !glass.animate) {
      const tok = this._mFresh(); this._mStopTurn(); this._mUntrap(); if (this._mDrag) this._mDrag.cancel();
      this.setState({ ...(from || { win: kind, winBack: true, winGo: '', more: false, moreClosing: false, ...extra }), moreIn: !moves || !!st.moreIn }, () => { if (tok !== this._mTok) return; this._mHold(tok); if (moves && !row) this._mPourOut(tok); });
      return;
    }
    const r = glass.getBoundingClientRect(), A = { w: r.width, h: r.height, r: this._mRight(r), radius: 18 }, tok = this._mFresh(); this._mUntrap();
    this.setState({ win: kind, winBack: true, winGo: 'in', more: false, moreIn: true, ...extra }, () => {
      if (tok !== this._mTok || !this.winEl || !this.menuEl) return; const W = this.winEl, b = W.getBoundingClientRect(), cs = getComputedStyle(glass);
      const m = morph(glass, this.menuEl, this.menuEl.querySelector(`[data-win="${kind}"]`), W, A, { w: b.width, h: b.height, r: parseFloat(cs.getPropertyValue('--wr')) || 20, radius: 24 });
      m.set(0); this._mTurn = { m, sp: spring(p => m.set(p)) }; this._mHold(tok); this._mTurnTo(1);
    });
  },
  /** One step back: the window turns into the menu it came from. */
  backWin() {
    const st = this.state; if (!st.win || st.moreClosing) return; if (!st.winBack) { this.closeMore(); return; } if (st.winGo === 'in') { this._mTurnTo(0); return; } if (st.winGo === 'back') return;
    const kind = st.win, glass = this.plateEl, rowOf = () => this.menuEl && this.menuEl.querySelector(`[data-win="${kind}"]`);
    if (this._mDrag) this._mDrag.cancel(); const tok = this._mFresh(); this._mUntrap();
    if (!this.motionOn() || !glass || !glass.animate) { this.setState({ win: null, winBack: false, more: true }, () => { this._mListen(tok); const f = rowOf(); f && f.focus({ preventScroll: true }); }); return; }
    const r = glass.getBoundingClientRect(), B = { w: r.width, h: r.height, r: this._mRight(r), radius: 24 };
    this.setState({ winGo: 'back' }, () => {
      if (tok !== this._mTok || !this.winEl || !this.menuEl) return; const m0 = this.menuEl.getBoundingClientRect(), row = rowOf();
      const m = morph(glass, this.menuEl, row, this.winEl, { w: m0.width, h: m0.height, r: 20, radius: 18 }, B);
      m.set(1); this._mTurn = { m, sp: spring(p => m.set(p), { x: 1 }) }; row && row.focus({ preventScroll: true }); this._mTurnTo(0);
    });
  },
  _mRight(r) { const h = this.plateEl.offsetParent, o = h && h.getBoundingClientRect(); return o ? o.right - r.right : 20; },
  // towards the window (1) or the menu (0); half way, the other one turns it round
  _mTurnTo(to) {
    const T = this._mTurn, tok = this._mTok; if (!T) return; const kind = this.state.win; if ((this.state.winGo === 'in') !== !!to) this.setState({ winGo: to ? 'in' : 'back' });
    if (to) this._mHold(tok); else { this._mUntrap(); const f = this.menuEl && this.menuEl.querySelector(`[data-win="${kind}"]`); f && f.focus({ preventScroll: true }); }
    T.sp.to(to, () => {
      if (tok !== this._mTok) return; this._mTurn = null;
      this.setState(to ? { winGo: '' } : { win: null, winGo: '', winBack: false, more: true }, () => { T.m.end(); if (to) { if (this._mDrag) this._mDrag.ends(); } else this._mListen(tok); });
    });
  },
  // the window has the keyboard, and keeps it: focus goes to the window itself, not to a field, so no phone keyboard jumps up
  _mHold(tok) {
    const w = this.winEl; if (!w) return; try { w.focus({ preventScroll: true }); } catch (e) { /* fine */ } this._mUntrap(); this._mTrap = attachTrap(w); if (this._mDrag) this._mDrag.ends();
    // taps in the first 200 ms are meant for what was there before: the window takes them, its keys don't
    w.setAttribute('data-busy', ''); this._mAddTimer(() => { if (tok === this._mTok && this.winEl) this.winEl.removeAttribute('data-busy'); }, 200);
  },

  /** what the template needs */
  plateVals() {
    const st = this.state, R = this._mRefs || (this._mRefs = { btn: n => { this.moreBtnEl = n; }, plate: n => this.plateRef(n), menu: n => { this.menuEl = n; }, win: n => this.winRef(n), close: () => this.closeMore(), back: () => this.backWin(), toggle: e => this.toggleMore(e) });
    return { plateOpen: !!(st.more || st.win || st.moreClosing), menuOn: !!(st.more || (st.moreClosing && !st.win) || st.winGo), win: st.win || null, winGo: st.winGo || '', winBack: !!st.winBack, moreExpanded: !!((st.more || st.win) && !st.moreClosing), moreScrimOn: !!st.moreIn,
      moreBtnRef: R.btn, plateRef: R.plate, menuRef: R.menu, winRef: R.win, closePlate: R.close, backWin: R.back, toggleMore: R.toggle };
  },

  openSnd() { this.openWin('snd'); },
  openWing() { this.openWin('wing', { wgSave: '', wgBack: '', wgSaid: '' }); },
  openAbout() { this.openWin('about'); },
  openFb() { this.openWin('fb', { fbDone: '', fbSent: false }); crumb('note', 'feedback opened'); },

  cleanupMotion() { this._mFresh(); this._mStopTurn(); this._mUntrap(); if (this._mDrag) { this._mDrag(); this._mDrag = null; } },
};
