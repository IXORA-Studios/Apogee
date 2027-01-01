// A night's plate on an ordinary page, and the moment it arrives beside the countdown on the launch page.
import { Component } from 'preact';
import { html } from '../proto/html.js';
import { plateSvg, loadStars } from './plate.js';
import { readBook, onBook } from './store';
import { onNight, justMarked } from './nights';
import { sting } from '../sound/engine';

/** the plate as a picture in a page. arrive: let it come, step by step */
export class Plate extends Component {
  shouldComponentUpdate(p) { return p.n.id !== this.props.n.id || p.n.there !== this.props.n.there || p.n.status !== this.props.n.status || p.n.net !== this.props.n.net || p.dark !== this.props.dark; }
  componentDidMount() { this.paint(!!this.props.arrive); }
  componentDidUpdate() { this.paint(false); }
  componentWillUnmount() { this.gone = true; clearTimeout(this.t); }
  async paint(arrive) { let stars = []; try { stars = await loadStars(); } catch { /* no stars now: the plate still has its line */ } if (this.gone || !this.el) return; const { n, dark } = this.props; this.el.innerHTML = plateSvg(n, { dark, lit: !!n.there, stars }); if (arrive) this.arrive(); }
  // Every step is caused by the one before. Liftoff stops the sky; the sky brings out its stars, the brightest first; the rocket
  // draws its line; the line cuts the rim; the cut closes the plate, and green runs round once, because something was live.
  arrive() {
    const svg = this.el.firstChild, q = s => svg.querySelector(s); if (!svg.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) { svg.animate?.([{ opacity: 0 }, { opacity: 1 }], 200); return; }
    const go = (e, k, delay, duration, easing = 'ease-out') => e && e.animate(k, { delay, duration, easing, fill: 'backwards' }), fade = [{ opacity: 0 }, {}];
    go(svg, [{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'scale(1)' }], 0, 320, 'cubic-bezier(.2,.8,.3,1)'); const st = [...q('.ps').children]; st.forEach((e, i) => go(e, fade, 260 + 620 * Math.sqrt(i / st.length), 220)); go(q('.pk'), fade, 200, 700); go(q('.pb'), fade, 620, 380);
    const line = q('.pl'); if (line) { line.style.strokeDasharray = '1 1'; const a = go(line, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], 950, 620, 'cubic-bezier(.5,0,.8,.6)'); a.onfinish = () => { line.style.strokeDasharray = ''; }; }
    go(q('.pc'), [{ opacity: 0 }, { opacity: 1 }], 1540, 60); const g = q('.pg'), turn = Math.round((this.props.n.az ?? 0) - 90); g.style.transformOrigin = '512px 512px'; g.style.transform = `rotate(${turn}deg)`;
    g.animate([{ opacity: 1, strokeDasharray: '0 1' }, { opacity: 1, strokeDasharray: '1 0', offset: .62 }, { opacity: 0, strokeDasharray: '1 0' }], { delay: 1580, duration: 900, easing: 'ease-in-out' }); this.t = setTimeout(() => sting('seal'), 1540);
  }
  render({ size = 120 }) { return html`<span class="kplate" style=${`width:${size}px;height:${size}px`} ref=${e => { this.el = e; }} aria-hidden="true"></span>`; }
}

/** beside the countdown: the plate of a launch you were at. It comes when the data says the rocket flew, and stays on that launch's page */
export class NightStamp extends Component {
  componentDidMount() { const f = () => this.forceUpdate(); this.a = onBook(f); this.b = onNight(f); }
  componentWillUnmount() { this.a(); this.b(); }
  render({ id, dark, onOpen }) {
    const n = readBook().nights[id]; if (!n || n.off || !n.there) return null; const now = justMarked(id);
    return html`<button class="knight" key=${id} onClick=${() => onOpen(n)}><${Plate} n=${n} dark=${dark} size=${160} arrive=${now} /><span class="knw" role="status"><b>You were there</b><span>It hangs in your wing</span></span></button>`;
  }
}
