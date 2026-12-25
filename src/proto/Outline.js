// One rocket's outline standing on the floor of its box, from the shared silhouette library. Rockets next to each other in boxes of
// the same height are to one scale. Nothing is loaded or drawn while the box isn't shown (it is only there on large windows).
import { Component } from 'preact';
import { html } from './html.js';

const TALLEST = 126;   // metres that fit a box: Starship and Super Heavy, with a little air
export class Outline extends Component {
  componentDidMount() { try { this.ro = new ResizeObserver(() => this.draw()); this.ro.observe(this.c); } catch (e) { /* no outline then */ } }
  componentDidUpdate() { this.draw(); }
  componentWillUnmount() { this.gone = true; this.ro && this.ro.disconnect(); }
  async draw() {
    const c = this.c, { name, metres, across, dark } = this.props; if (!c || !c.clientWidth || !c.clientHeight) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = Math.round(c.clientWidth * dpr), H = Math.round(c.clientHeight * dpr), sig = [name, metres, dark, W, H].join('|'); if (sig === this.sig) return; this.sig = sig;
    try {
      const S = await import('../silhouettes/index.js'), k = S.silhouetteFor(name, metres >= 8 && metres <= 130 ? metres : undefined, across), [w, h, p] = S.sizeOf(k), im = await S.pictureOf(k, 500); if (this.gone || this.sig !== sig) return;
      const s = Math.min(H / TALLEST, W / Math.max(1, w - 2 * p)), g = c.getContext('2d'); c.width = W; c.height = H; g.imageSmoothingQuality = 'high'; g.drawImage(im, (W - w * s) / 2, H - (h - p) * s, w * s, h * s);
      g.globalCompositeOperation = 'source-in'; const l = g.createLinearGradient(0, 0, W, 0); (dark ? ['#7d8683', '#4a5250'] : ['#3a4042', '#23282a']).forEach((x, i) => l.addColorStop(i, x)); g.fillStyle = l; g.fillRect(0, 0, W, H);
    } catch (e) { this.sig = ''; }
  }
  render() { return html`<canvas class="nout" ref=${n => { this.c = n; }} aria-hidden="true"></canvas>`; }
}
