// Puts the Gate and the halls (scene.js) into the app: gives them the app's data, fills the window behind the bars, and keeps
// them ready for a few minutes after you leave, so coming back doesn't load anything again.
import { Component } from 'preact';
import { html } from '../../proto/html.js';
import { hallScene } from './scene.js';
import { hallWords } from './words.js';
import { COMPANIES, STATIONS, MISSIONS, VEHICLES } from '../catalog.js';
import { deep, fleetData, get, onModel } from '../model.js';
import { allLaunches, recentLaunches } from '../../sky/launches';
import { go, openSearch } from '../../nav.js';

const KEEP_MS = 5 * 60e3, DEEP_KEY = { voyager1: 'v1' };
let scene = null, host = null, keepT = 0, families = null, asked = null;
const waiting = new Set();

function loadFamilies() { return asked || (asked = fetch('data/rockets.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null).then(d => { families = (d && Array.isArray(d.families) && d.families) || []; waiting.forEach(f => f()); })); }
const has = p => !!get(...p.split('/'));
const words = () => hallWords({ families: families || [], launches: [...allLaunches(), ...recentLaunches()], fleet: fleetData(), stations: STATIONS, missions: MISSIONS, companies: COMPANIES, vehicles: VEHICLES, has, distance: k => { const d = deep(DEEP_KEY[k]); return d ? d.km : null; } });
/** Can this device draw them at all? (WebGL 2, and a browser that can unpack their files) */
export const hallsWork = (() => { let ok = null; return () => { if (ok === null) { try { const c = document.createElement('canvas').getContext('webgl2'); ok = !!c && typeof DecompressionStream === 'function'; c?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { ok = false; } } return ok; }; })();
// load the other halls while you stand at the Gate, unless the connection is a mobile one or saves data
const eager = () => { const c = navigator.connection; return !(c && (c.saveData || c.type === 'cellular' || /2g|3g/.test(c.effectiveType || ''))); };
function drop() { clearTimeout(keepT); keepT = 0; scene?.free(); scene = null; }

/** props: path ('' or 'hall/…'), dark, onRoute(path, push), onOpen(path), onDeep(on), onFail() */
export class Halls extends Component {
  componentDidMount() {
    host = this; clearTimeout(keepT); keepT = 0; loadFamilies();
    this.ap = this.el.closest('.ap'); this.ap?.setAttribute('data-stage', '');
    if (scene && scene.path !== this.props.path) scene.api.show(this.props.path);
    if (!scene) scene = this.make();
    this.el.appendChild(scene.el); this.place(); scene.api.dark(!!this.props.dark); scene.api.attach(); scene.api.retheme(); scene.api.refresh();
    const news = () => scene?.api.refresh(); waiting.add(news); this.offM = onModel(news); this.off = () => { waiting.delete(news); this.offM(); };
    this.iv = setInterval(() => { if (!document.hidden) news(); }, 60000);
    this.ro = new ResizeObserver(() => this.place()); if (this.ap) this.ro.observe(this.ap); this.ro.observe(this.el.parentElement);
  }
  make() {
    const s = { path: this.props.path, free() { this.api.free(); } };
    s.api = hallScene({
      dark: !!this.props.dark, path: this.props.path, words, has, eager,
      deep: on => host?.props.onDeep(on), route: (p, push, name) => { s.path = p; if (!host) return; host.props.onRoute(p, push); document.title = (name ? name + ' · ' : '') + 'Explore · Apogee'; }, open: p => host?.props.onOpen(p),
      go, search: () => openSearch('explore'), fail: () => { if (scene === s) scene = null; host?.props.onFail(); }, lost: () => { if (scene === s) { drop(); if (host) { scene = host.make(); host.el.appendChild(scene.el); host.place(); scene.api.attach(); } } },
    });
    s.el = s.api.el; return s;
  }
  // the scene covers the whole window, behind the header and the tabs
  place() { if (!scene || !this.ap || !this.el) return; const a = this.ap.getBoundingClientRect(), b = this.el.getBoundingClientRect(); Object.assign(scene.el.style, { left: a.left - b.left + 'px', top: a.top - b.top + 'px', width: a.width + 'px', height: a.height + 'px' }); }
  componentDidUpdate(p) { if (!scene) return; if (p.dark !== this.props.dark) scene.api.dark(!!this.props.dark); if (p.path !== this.props.path && this.props.path !== scene.path) { scene.path = this.props.path; scene.api.show(this.props.path); } }
  componentWillUnmount() {
    this.off?.(); clearInterval(this.iv); this.ro?.disconnect(); this.ap?.removeAttribute('data-stage'); if (host === this) host = null;
    if (scene) { scene.api.detach(); scene.el.remove(); clearTimeout(keepT); keepT = setTimeout(drop, KEEP_MS); }
    this.props.onDeep(false);
  }
  shouldComponentUpdate(n) { return n.dark !== this.props.dark || n.path !== this.props.path; }
  render() { return html`<div class="xstage" ref=${e => { this.el = e || this.el; }} style="position:relative;width:100%;height:0"></div>`; }
}
