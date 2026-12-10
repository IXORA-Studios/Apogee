// Launch day: the flight takes over. The drum (IXORA guide, Timeline v4): a fixed index, the flight rolls past;
// flat in the middle, curved at the ends (sine, 72°); engraved marks; events as slits; the event at the index lights
// green; the flown part of the foot seam is lit. The strip below shows the whole flight with a window on what the
// drum shows. Drag to jog; LIVE returns. Drawn on one canvas, only when the second changes or while dragging.
import { Component } from 'preact';
import { html } from '../proto/html.js';
// @ts-ignore
import { eventTitle, shortRocket } from './ics.mjs';

const p2 = n => String(n).padStart(2, '0');
export const tStr = s => { const a = Math.abs(Math.round(s)), h = Math.floor(a / 3600), m = Math.floor(a % 3600 / 60), x = a % 60; return `T${s < 0 ? '−' : '+'}${h ? h + ':' : ''}${p2(m)}:${p2(x)}`; };
const DONE = new Set(['Success', 'Failure', 'Partial Failure']);

/** is this launch's day on? firm time, from 2 h before to 1 h after (or while in flight) */
export function launchDayOn(l, now = Date.now()) {
  if (!l) return false; const t = Date.parse(l.net), firm = l.prec === 'SEC' || l.prec === 'MIN';
  return l.status === 'In Flight' || (firm && (l.status === 'Go' || l.status === 'Hold') && t - now < 2 * 3600e3 && now - t < 3600e3) || (DONE.has(l.status) && now - t < 1800e3 && now - t > -60e3);
}

export class Drum extends Component {
  constructor(p) { super(p); this.off = 0; this.span = 300; }
  componentDidMount() { this.draw(); this.ro = new ResizeObserver(() => this.draw()); this.cv && this.ro.observe(this.cv); }
  componentDidUpdate() { this.draw(); }
  componentWillUnmount() { this.ro && this.ro.disconnect(); clearTimeout(this.liveT); }
  met() { return (Date.now() - Date.parse(this.props.l.net)) / 1000; }
  at() { return this.met() + this.off; }
  draw() {
    const cv = this.cv, l = this.props.l; if (!cv || !l) return;
    const W = cv.clientWidth, H = cv.clientHeight, dpr = Math.min(2, devicePixelRatio || 1); if (!W) return;
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    // until you zoom, the drum spans enough to show the next event, and less on a narrow screen
    if (!this.zoomed) { const met0 = this.met(), nx = (l.timeline || []).find(e => e[0] > met0 + this.off), base = W < 500 ? 150 : 300; this.span = Math.min(1800, Math.max(base, nx ? Math.abs(nx[0] - met0 - this.off) * 1.2 : base)); }
    const g = cv.getContext('2d'), dark = this.props.dark, ev = l.timeline || [], tc = this.at(), met = this.met(), half = this.span;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const ink = dark ? '236,232,223' : '29,32,33', cx = W / 2, A = 72 * Math.PI / 180, R = W / 2 - 14;
    const X = s => { const u = (s - tc) / half; if (Math.abs(u) > 1.12) return null; return cx + R * Math.sin(Math.max(-1.12, Math.min(1.12, u)) * A) / Math.sin(A); };
    const foot = H - 22;
    // foot seam: dark cut, flown part lit green from inside
    g.fillStyle = dark ? '#0f1112' : '#141617'; g.fillRect(14, foot, W - 28, 3);
    const xm = X(met); const flownTo = xm == null ? (met > tc ? W - 14 : 14) : xm;
    if (flownTo > 14) { const gr = g.createLinearGradient(14, 0, flownTo, 0); gr.addColorStop(0, 'rgba(63,224,138,.35)'); gr.addColorStop(1, 'rgba(143,247,191,1)'); g.fillStyle = gr; g.fillRect(14, foot, flownTo - 14, 3); g.shadowColor = 'rgba(63,224,138,.6)'; g.shadowBlur = 6; g.fillRect(Math.max(14, flownTo - 2), foot, 2, 3); g.shadowBlur = 0; }
    // marks: every 10 s small, every minute taller with a label (rounder steps when zoomed out)
    const perMin = (W / 2) / half * 60, big = perMin >= 46 ? 60 : perMin * 5 >= 46 ? 300 : 600, step = big / 6;
    for (let s = Math.ceil((tc - half * 1.12) / step) * step; s <= tc + half * 1.12; s += step) {
      const x = X(s); if (x == null) continue; const isBig = Math.round(s) % big === 0, u = Math.abs((s - tc) / half), a = (isBig ? .55 : .25) * (1 - .55 * Math.min(1, u));
      g.strokeStyle = `rgba(${ink},${a})`; g.lineWidth = 1; g.beginPath(); g.moveTo(x + .5, foot - (isBig ? 14 : 7)); g.lineTo(x + .5, foot - 1); g.stroke();
      if (dark) { } else { g.strokeStyle = `rgba(255,255,255,${a * .9})`; g.beginPath(); g.moveTo(x + 1.5, foot - (isBig ? 14 : 7)); g.lineTo(x + 1.5, foot - 1); g.stroke(); }
      if (isBig && u < .9) { g.fillStyle = `rgba(${ink},${.6 * (1 - .5 * u)})`; g.font = '500 10px "Red Hat Mono", monospace'; g.textAlign = 'center'; g.fillText(s === 0 ? 'T0' : (s > 0 ? '+' : '−') + p2(Math.floor(Math.abs(s) / 60)) + ':00', x, H - 6); }
    }
    // events: slits with names, alternating rows so neighbours don't collide
    let row = 0, lastX = -1e9;
    ev.forEach((e, i) => {
      const x = X(e[0]); if (x == null) return; if (x - lastX < 70) row = (row + 1) % 2; else row = 0; lastX = x;
      const passed = e[0] <= met, atIdx = Math.abs(x - cx) < 6 || (passed && (ev[i + 1] ? ev[i + 1][0] > tc : true) && e[0] <= tc && tc - e[0] < half * .25);
      const y = 18 + row * 20, u = Math.abs(x - cx) / (W / 2);
      g.fillStyle = passed ? 'rgba(63,224,138,.95)' : `rgba(${ink},${.75 - .4 * u})`;
      g.fillRect(x - 1, y + 4, 2, foot - y - 6);
      g.font = (atIdx ? '600 ' : '500 ') + '12px "Red Hat Text", sans-serif'; g.textAlign = x < 60 ? 'left' : x > W - 60 ? 'right' : 'center';
      g.fillStyle = atIdx ? (dark ? '#8ff7bf' : '#157a47') : `rgba(${ink},${(passed ? .55 : .9) - .45 * u})`; g.fillText(e[1], x, y);
    });
    // the fixed index: an engraved hairline with a pearl tip
    g.strokeStyle = dark ? 'rgba(236,232,223,.85)' : 'rgba(29,32,33,.85)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx, 4); g.lineTo(cx, foot + 6); g.stroke();
    const pg = g.createRadialGradient(cx - 1.5, 2.5, 0, cx, 4, 5); pg.addColorStop(0, '#fff'); pg.addColorStop(.6, '#d9d3e6'); pg.addColorStop(1, '#b8a6e0'); g.fillStyle = pg; g.beginPath(); g.arc(cx, 4, 4, 0, 6.283); g.fill();
  }
  down = e => { this.drag = { x: e.clientX, off: this.off }; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (x) {} clearTimeout(this.liveT); };
  move = e => { if (!this.drag || !this.cv) return; const W = this.cv.clientWidth; this.off = this.drag.off - (e.clientX - this.drag.x) / (W / 2) * this.span * .8; this.draw(); this.props.onScrub && this.props.onScrub(this.off); };
  up = () => { if (!this.drag) return; this.drag = null; this.props.onScrub && this.props.onScrub(this.off); };
  wheel = e => { if (!(e.ctrlKey || e.metaKey)) { this.off += e.deltaY * .4 * this.span / 300; } else { e.preventDefault(); this.zoomed = true; this.span = Math.max(60, Math.min(3600, this.span * Math.exp(e.deltaY * .002))); } this.draw(); this.props.onScrub && this.props.onScrub(this.off); };
  key = e => { const k = e.key; if (k === 'ArrowLeft' || k === 'ArrowRight') { this.off += (k === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 60 : 10); } else if (k === '+' || k === '=') { this.zoomed = true; this.span = Math.max(60, this.span / 1.5); } else if (k === '-') { this.zoomed = true; this.span = Math.min(3600, this.span * 1.5); } else if (k === 'Home' || k === 'l') this.off = 0; else return; e.preventDefault(); this.draw(); this.props.onScrub && this.props.onScrub(this.off); };
  live() { this.off = 0; this.draw(); this.props.onScrub && this.props.onScrub(0); }
  render() {
    const l = this.props.l, ev = l.timeline || [];
    // the strip: the whole flight on one line, flown part green, a window on what the drum shows
    const a = Math.min(ev.length ? ev[0][0] : -1800, -600), b = Math.max(ev.length ? ev[ev.length - 1][0] : 1800, 600), met = this.met(), tc = this.at();
    const P = s => Math.max(0, Math.min(100, (s - a) / (b - a) * 100));
    return html`<div class="ldrum">
      <canvas class="sunk ldcv" tabindex="0" role="img" aria-label=${'Flight timeline at ' + tStr(tc) + '. Arrow keys move, plus and minus zoom, Home returns to live.'} ref=${n => (this.cv = n)} onPointerDown=${this.down} onPointerMove=${this.move} onPointerUp=${this.up} onPointerCancel=${this.up} onWheel=${this.wheel} onKeyDown=${this.key}></canvas>
      <div class="ldstrip" onClick=${e => { const r = e.currentTarget.getBoundingClientRect(); this.off = a + (e.clientX - r.left) / r.width * (b - a) - met; this.draw(); this.props.onScrub && this.props.onScrub(this.off); }}>
        <span class="ldfl" style=${'width:' + P(met).toFixed(2) + '%'}></span>
        ${ev.map(e => html`<span class="ldev ${e[0] <= met ? 'on' : ''}" style=${'left:' + P(e[0]).toFixed(2) + '%'}></span>`)}
        <span class="ldwin" style=${`left:${P(tc - this.span).toFixed(2)}%;width:${(P(tc + this.span) - P(tc - this.span)).toFixed(2)}%`}></span>
      </div>
    </div>`;
  }
}

/** the takeover card: countdown or mission time, what's next, the drum, webcast */
export class LaunchDay extends Component {
  state = { off: 0 };
  render() {
    const { l, dark, onOpen, onHide } = this.props, t = Date.parse(l.net), met = (Date.now() - t) / 1000, ev = l.timeline || [];
    const nx = ev.find(e => e[0] > met), last = [...ev].reverse().find(e => e[0] <= met), vid = (l.vids || [])[0], hold = l.status === 'Hold', done = DONE.has(l.status);
    const big = hold ? 'HOLD' : done ? (l.status === 'Success' ? 'Success' : l.status === 'Failure' ? 'Failure' : 'Partial failure') : tStr(met).replace(/^T[−+]/, '');
    return html`<div class="lday1" aria-live="polite">
      <div class="mono" style="display:flex;align-items:center;gap:8px"><span class="seam ${hold ? 'amb' : done ? (l.status === 'Success' ? 'pearl' : 'rose') : 'lit'}" style="width:4px;height:14px"></span>Launch day · ${shortRocket(l.rocket) || l.provider}</div>
      <div class="ldtitle">${eventTitle(l)}</div>
      <div class="ldclock ${hold ? 'amb' : ''}"><span class="ldt">${hold || done ? '' : met < 0 ? 'T−' : 'T+'}</span>${big}</div>
      <div class="ldnext">${hold ? 'Holding. The count resumes when the team sets a new time.' : done ? (l.failreason || 'The flight is over.') : nx ? html`Next: <b>${nx[1]}</b> in ${tStr(nx[0] - met).replace(/^T[−+]/, '')}${last ? html` · last: ${last[1]}` : null}` : met < 0 ? 'Counting down to liftoff' : 'Flight plan complete'}${this.state.off ? html` · <button class="ldlive" onClick=${() => { this.drum && this.drum.live(); }}>Back to live</button>` : null}</div>
      ${ev.length ? html`<${Drum} l=${l} dark=${dark} ref=${c => (this.drum = c)} onScrub=${o => this.setState({ off: Math.round(o) })} />` : html`<div class="lemd" style="margin:10px 0">No published flight plan for this launch: Apogee follows the countdown and the outcome.</div>`}
      <div class="lacts" style="margin-top:12px">
        ${vid ? html`<span class="pfloor"><a class="raised key" data-lit="1" href=${vid.url} target="_blank" rel="noopener"><svg width="18" height="18" aria-hidden="true" style="margin:-3px 6px -3px -4px;vertical-align:middle"><use href="#ic-play"></use></svg>${vid.live || l.live ? 'Watch live' : 'Webcast'}</a></span>` : null}
        ${onOpen ? html`<button class="raised key lsec" data-lit="1" onClick=${onOpen}>Flight details</button>` : null}
        ${onHide ? html`<button class="lquiet" style="margin:0;color:var(--ink2)" onClick=${onHide}>Hide for now</button>` : null}
      </div>
      <div class="mono lsrc" style="padding-top:8px">The plan as published; the flight itself may differ</div>
    </div>`;
  }
}
