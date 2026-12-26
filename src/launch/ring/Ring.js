// Puts the ring (scene.js) into Launches: gives it the schedule and the words, fills the window behind the bars, and keeps it
// ready for a few minutes after you leave.
import { Component } from 'preact';
import { html } from '../../proto/html.js';
import { ringScene } from './scene.js';
import { ringOf } from './order.js';
import { allLaunches, recentLaunches, readWatch, movedInCalendar, launchesAt, onWatch } from '../../sky/launches';
import { statusOf, titleOf, shortSite } from '../LaunchesTab.js';
import { shortRocket } from '../ics.mjs';
import { P as XP } from '../../explore/links.js';
import { travel } from '../../planet/travel.js';

const KEEP_MS = 5 * 60e3, DAY = 864e5, esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
let scene = null, host = null, keepT = 0;
const drop = () => { clearTimeout(keepT); keepT = 0; scene?.free(); scene = null; };

// ---- the words
const hm = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), day = (t, o = {}) => new Date(t).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', ...o });
const u = (n, w) => `<span>${n}</span><u>${w}</u>`;
/** the clock, as precisely as the time is known; null when nothing counts */
export function clockOf(o, now = Date.now()) {
  const l = o.l, ms = o.t - now; if (o.gone || l.status === 'Hold' || o.day || o.st.pending) return null;
  const s = Math.floor(Math.abs(ms) / 1000), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
  if (l.prec === 'HR') return ms <= 0 ? null : d ? u(d, 'd') + u(h, 'h') : h ? '<u>about</u>' + u(h, 'h') : '<span>Within the hour</span>';
  const t = d ? u(d, 'd') + u(h, 'h') : h ? u(h, 'h') + u(m, 'min') : u(m, 'min') + u(s % 60, 's');
  return (ms < 0 ? '<u>T+</u>' : '') + t;
}
const seam = (cut, t) => `<p class="r-mono r-k"><s class="${cut === 'lit' ? 'r-lit' : cut === 'amb' ? 'r-amb' : cut === 'rose' ? 'r-rose' : ''}"></s>${esc(t)}</p>`;
/** what is written about the launch in front, or about the whole ring */
export function wordsOf(o, wide, ring, now = Date.now(), watched = {}) {
  if (!o) return seam('', 'Launches') + '<h1>Nothing on the ring</h1><p class="r-sub">No launch has a day yet, or the schedule hasn’t loaded. It tries again on its own.</p>';
  if (wide) { const n = ring.items.filter(x => !x.gone).length; return `${seam('', 'Launches')}<h1>${n} on the ring</h1><p class="r-sub">Standing in the order they leave.${ring.rest ? ` ${ring.rest} more ${ring.rest === 1 ? 'is' : 'are'} on the list, most without a day yet.` : ''}</p>`; }
  const l = o.l, s = o.st, hold = l.status === 'Hold', rk = shortRocket(l.rocket || ''), name = titleOf(l), site = shortSite(l), v = XP.vehicle(l), by = l.providerAbbr && l.providerAbbr.length <= 6 && (l.provider || '').length > 14 ? l.providerAbbr : l.provider, live = l.status === 'In Flight';
  const word = o.gone || s.pending || s.scrub || hold || live ? s.word : o.state === 1 ? (l.prec === 'HR' ? 'Go · to the hour' : s.word) : 'Not firm yet', cut = o.gone ? s.cut : o.state === 2 ? 'amb' : o.state === 1 ? 'lit' : '';
  const rocket = v ? `<a href="#explore/${esc(v)}" data-a="rocket">${esc(rk)}</a>` : esc(rk), sub = [name === rk ? '' : rocket, esc(by), esc(site)].filter(Boolean).join(' · ');
  const c = clockOf(o, now), days = Math.max(0, Math.round((o.t - now) / DAY)), tz = o.day ? { timeZone: 'UTC' } : {};
  const clk = o.gone || s.pending ? `<span>${hm(o.t)}</span>` : hold ? '<span>No new time yet</span>' : o.day ? (days ? u(days, days === 1 ? 'day' : 'days') : '<span>Today</span>') : c || `<span>${hm(o.t)}</span>`;
  const when = o.gone ? `Lifted off ${esc(day(o.t))}<span class="r-xt">. Its place on the ring is empty.</span>` : s.pending ? `Was due ${esc(day(o.t))}. No word yet on how it went.` : hold ? `Was set for ${esc(day(o.t, { weekday: 'short' }))}, ${hm(o.t)}` : live ? `Lifted off at ${hm(o.t)}` : o.day ? `Not before ${esc(day(o.t, tz))}` : `${esc(day(o.t))}, ${l.prec === 'HR' || !o.state ? 'about ' : ''}${hm(o.t)}`;
  const w = !!watched[l.id];
  return `${seam(cut, word)}<h1>${esc(name)}</h1><p class="r-sub">${sub}</p><div class="r-clk"${c ? ' data-t="1"' : ''}>${clk}</div><p class="r-sub">${when}</p>
  <div class="r-acts">${o.gone ? '' : `<span class="r-pf"><button class="r-key" data-a="watch" aria-pressed="${w}">${w ? 'Watching' : 'Watch'}</button></span>`}<button class="r-key" data-a="open">Details</button><button class="r-key" data-a="back">Step back</button></div>`;
}

/** props: dark, id (the launch to stand in front of), onOpen(id), onWatch(launch), onRocket(path, name), onList(view), onFail() */
export class Ring extends Component {
  componentDidMount() {
    host = this; clearTimeout(keepT); keepT = 0; this.ap = this.el.closest('.ap'); this.ap?.setAttribute('data-stage', '');
    try { if (!scene) scene = this.make(); else scene.lay(this.ring(), this.props.id || undefined); } catch (e) { console.error('Launches:', e); this.props.onFail(); return; }
    this.show(); this.offW = onWatch(() => { scene?.say(); this.setState({}); });
    this.ro = new ResizeObserver(() => this.place()); if (this.ap) this.ro.observe(this.ap); this.ro.observe(this.el.parentElement);
  }
  show() { this.el.prepend(scene.el); this.place(); scene.dark(!!this.props.dark); scene.attach(); travel.scene('launches', scene); }
  ring() { return ringOf(allLaunches(), recentLaunches(), statusOf); }
  make() {
    const s = ringScene({
      dark: !!this.props.dark, ring: this.ring(), id: this.props.id || null, wide: false, words: (o, wide, ring) => wordsOf(o, wide, ring, Date.now(), readWatch()), clock: o => clockOf(o),
      act: (a, o) => { const p = host?.props; if (!p || !o) return; if (a === 'open') p.onOpen(o.id); else if (a === 'watch') p.onWatch(o.l); else if (a === 'rocket') p.onRocket(XP.vehicle(o.l), titleOf(o.l)); },
      fail: e => { console.error('Launches:', e); if (scene !== s) return; drop(); host?.props.onFail(); },
      lost: () => { if (scene !== s) return; const id = s.id; drop(); if (host) try { scene = host.make(); if (id) scene.go(id); host.show(); } catch { host.props.onFail(); } },
    });
    return s;
  }
  // the scene covers the whole window, behind the header and the tabs
  place() { if (!scene || !this.ap || !this.el) return; const a = this.ap.getBoundingClientRect(), b = this.el.getBoundingClientRect(), css = { left: a.left - b.left + 'px', top: a.top - b.top + 'px' }; Object.assign(scene.el.style, css, { width: a.width + 'px', height: a.height + 'px' }); if (this.top) Object.assign(this.top.style, { top: a.top - b.top + 'px', width: a.right - b.left + 'px' }); }
  componentDidUpdate(p) { if (!scene || !this.ro) return; if (p.dark !== this.props.dark) scene.dark(!!this.props.dark); if (p.tick !== this.props.tick) scene.lay(this.ring()); if (p.id !== this.props.id && this.props.id) scene.go(this.props.id); }
  componentWillUnmount() {
    this.offW?.(); this.ro?.disconnect(); this.ap?.removeAttribute('data-stage'); if (host === this) host = null;
    // on the way to another page the ring stays until it has sunk
    const s = scene, off = () => { s.detach(); s.el.remove(); if (scene !== s) return; clearTimeout(keepT); keepT = setTimeout(drop, KEEP_MS); }; if (s && !travel.leave('launches', off)) off();
  }
  render() {
    const moved = movedInCalendar(), at = launchesAt(), age = at ? (Date.now() - Date.parse(at)) / 36e5 : 0;
    return html`<div class="rstage" ref=${e => { this.el = e || this.el; }}>
      <div class="r-top" ref=${e => { this.top = e || this.top; }}>
        <button class="r-key r-list" onClick=${() => this.props.onList('up')}><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h9"/></svg>List</button>
        ${moved.length ? html`<button class="r-note" onClick=${() => this.props.onList('watch')}><s class="r-amb"></s><span><b>${moved.length === 1 ? titleOf(moved[0].l) + ' moved.' : moved.length + ' watched launches moved.'}</b> Your calendar still has the old time.</span></button>` : null}
        ${age > 3 ? html`<p class="r-note" role="status"><s class="r-amb"></s><span><b>Schedule is ${age >= 48 ? Math.floor(age / 24) + ' days' : Math.floor(age) + ' h'} old.</b> Times may have moved since.</span></p>` : null}
      </div></div>`;
  }
}
