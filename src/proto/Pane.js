// A window that comes out of the key that was pressed: the same glass, drop, head and lower edge as the windows of the "…" menu
// (plate.js, motion.js), but next to whatever opened it. Launch alerts on Now and the calendar windows on Launches use it.
//   html`<${Pane} eyebrow="Watching" title="…" label="…" motion=${on} onClose=${fn}>${close => html`…`}<//>`   close() pours it back first
import { Component } from 'preact';
import { html } from './html.js';
import { pour, pourBack, turnBack, lastPressed, place } from './plate.js';
import { attachDrag, attachTrap } from './motion.js';
import { uiSound } from '../sound/engine';

const DIALOGS = '[role="dialog"][aria-modal="true"]';
export class Pane extends Component {
  constructor(p) { super(p); this.close = this.close.bind(this); this.put = this.put.bind(this); }
  parts() { return [this.win.querySelector('.xwh'), ...this.win.querySelectorAll('.xwb>*')].filter(Boolean).slice(0, 12); }
  // next to its key, clear of the header and of a phone's tab bar
  put() {
    const W = innerWidth, H = innerHeight, phone = W < 560, bar = document.querySelector('.ap .tabs'), b = bar && bar.offsetParent !== null ? bar.offsetHeight : 0, g = this.glass, k = this.key && this.key.isConnected && this.key.getBoundingClientRect();
    const w = g.offsetWidth, h = g.offsetHeight, K = k && k.width ? k : { left: (W - w) / 2, top: H * .4, width: w, height: 0 }, at = place(K, W, H, w, h, { bottom: b ? b + 12 : 20, side: phone ? 12 : 20 });
    this.box.style.setProperty('--x', at.x + 'px'); this.box.style.setProperty('--y', at.y + 'px');
  }
  componentDidMount() {
    const g = this.glass, act = document.activeElement; this.key = lastPressed(); this.home = this.key || (act && act !== document.body ? act : null); this.put(); addEventListener('resize', this.put); uiSound('open');
    this.trap = attachTrap(this.win); this.win.focus({ preventScroll: true });
    this.drag = attachDrag(g, { win: () => !this.going, scrim: () => this.veil, onClose: this.close }); this.drag.ends();
    // Escape closes this window only, and only if no other one lies over it
    this.onKey = e => { if (e.key !== 'Escape' || !this.win) return; const top = [...document.querySelectorAll(DIALOGS)].pop(); if (top && top !== this.win && !top.contains(this.win)) return; e.stopPropagation(); e.preventDefault(); this.close(); }; window.addEventListener('keydown', this.onKey, true);
    if (!this.moves()) { this.veil.classList.add('on'); return; }
    void this.veil.offsetWidth; this.veil.classList.add('on'); const P = this.P = pour(g, this.key, this.parts()); if (!P) return;
    P.fade.finished.then(() => { if (this.P === P) P.pearl.remove(); }, () => {});
    this.t = setTimeout(() => { if (this.P === P) { this.P = null; P.all.forEach(a => a.cancel()); P.pearl.remove(); } }, P.end + 80);
  }
  moves() { return this.props.motion !== false && !!(this.glass && this.glass.animate) && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }
  /** pours the window back into its key, then says it is closed; then() runs after that */
  close(then) {
    if (this.going) return; this.going = true; uiSound('close'); this.trap(); this.win.setAttribute('data-busy', ''); this.veil.classList.remove('on'); clearTimeout(this.t);
    const end = () => {
      if (this.gone) return; this.gone = true; const act = document.activeElement;
      if (this.home && this.home.isConnected && (!act || act === document.body || this.win.contains(act))) { try { this.home.focus({ preventScroll: true }); } catch (e) { /* fine */ } }   // unless they have gone on to something else
      this.props.onClose(); if (typeof then === 'function') then();
    };
    if (!this.moves()) { end(); return; } const P = this.P; let ms;
    if (P && P.pearl.isConnected) ms = turnBack(P); else { const Q = pourBack(this.glass, this.key && this.key.isConnected ? this.key : null, this.parts()); if (!Q) { end(); return; } ms = Q.end; }
    this.t = setTimeout(end, Math.ceil(ms) + 30);
  }
  componentWillUnmount() { this.gone = true; clearTimeout(this.t); this.trap(); this.drag(); removeEventListener('resize', this.put); window.removeEventListener('keydown', this.onKey, true); this.box.querySelectorAll('.xpearl').forEach(n => n.remove()); }
  render({ eyebrow, title, label, children }) {
    const X = (cls, n) => html`<svg class=${cls} width=${n} height=${n} aria-hidden="true"><use href="#ic-close"></use></svg>`;
    return html`<div class="xmenu-scrim deep pane" ref=${n => { this.veil = n; }} onClick=${this.close} aria-hidden="true"></div>
      <div class="xat" ref=${n => { this.box = n; }}><div class="xplate glass w at" ref=${n => { this.glass = n; }} data-lit="1">
        <div class="xwin" ref=${n => { this.win = n; }} role="dialog" aria-modal="true" aria-label=${label || title} tabindex="-1">
          <div class="xwh"><div class="xwtt">${eyebrow ? html`<div class="mono">${eyebrow}</div>` : null}<h2 class="xwt">${title}</h2></div><span class="xwx"><button class="lens" data-lit="1" data-snd="none" aria-label="Close" onClick=${this.close}><span class="pr spec"></span><span class="gl">${X('hi', 18)}${X('ink', 18)}</span></button></span></div>
          <div class="xwb">${typeof children === 'function' ? children(this.close) : children}</div>
        </div><div class="xwf" aria-hidden="true"><i class="seam"></i></div>
      </div></div>`;
  }
}
