// The search palette: one field for everything, opened from the header's lens, Ctrl/⌘ K, "/" or the globe's field.
// Results come grouped (Launches, In orbit, Explore, Pages & settings), best group first; chips narrow the scope.
// Keyboard: ↑ ↓ move, Enter opens, Tab and Shift+Tab change scope, Esc closes. ARIA combobox with a listbox.
import { Component } from 'preact';
import { html } from '../proto/html.js';
import { search, marks, warm, recents, remember, forgetRecents, GROUPS } from './engine.js';
import { go } from '../nav.js';
import { allLaunches } from '../sky/launches';
// @ts-ignore plain JS shared with the data job
import { shortRocket, plainMission } from '../launch/ics.mjs';

const DONE = new Set(['Success', 'Failure', 'Partial Failure']);
const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform || '');

export class Palette extends Component {
  constructor(p) { super(p); this.state = { q: '', scope: p.scope || 'all', act: 0 }; }
  componentDidMount() {
    warm();
    requestAnimationFrame(() => { if (this.inp) { this.inp.focus(); this.inp.select(); } });
    this.prevFocus = document.activeElement;
  }
  componentWillUnmount() { try { this.prevFocus && this.prevFocus.focus && this.prevFocus.focus({ preventScroll: true }); } catch (e) { /* fine */ } }
  componentDidUpdate(pp) { if (pp.scope !== this.props.scope && this.props.scope) this.setState({ scope: this.props.scope, act: 0 }); }

  pick(r) {
    if (!r) return;
    remember(r);
    this.props.onClose();
    if (r.run) r.run(); else if (r.to) go(r.to);
  }
  // what shows before anything is typed: where you went last, then a few good places to start
  starters() {
    const rec = recents().filter(r => r.to).slice(0, 5);
    const now = Date.now(), next = allLaunches().filter(l => !DONE.has(l.status) && Date.parse(l.net) > now - 3600e3).slice(0, 2);
    const sug = [
      ...next.map(l => ({ id: 'launch:' + l.id, title: plainMission(l) ? shortRocket(l.rocket) : l.mission, sub: 'Next up · ' + shortRocket(l.rocket), icon: 'ic-rocket', to: { tab: 'launches', launch: l.id }, group: 'launches' })),
      { id: 'sat:25544', title: 'ISS', sub: 'On the globe · crewed now', icon: 'ic-station', to: { tab: 'orbit', osel: 'iss' }, group: 'orbit' },
      { id: 'x:vehicle/starship', title: 'Starship', sub: 'Explore · flights, records, next flight', icon: 'ic-starship', to: { tab: 'explore', path: 'vehicle/starship' }, group: 'explore' },
      { id: 'x:mission/artemis', title: 'Artemis', sub: 'Explore · the return to the Moon', icon: 'ic-mission', to: { tab: 'explore', path: 'mission/artemis' }, group: 'explore' },
    ].filter(s => !rec.some(r => r.id === s.id)).slice(0, 5 - Math.min(2, rec.length));
    const groups = [];
    if (rec.length) groups.push({ key: 'recent', title: 'Recent', items: rec, total: rec.length, clear: true });
    groups.push({ key: 'start', title: 'Try', items: sug, total: sug.length });
    return { groups, counts: {}, total: 0, words: [] };
  }
  onKey(e, flat, res) {
    const st = this.state;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = flat.length; if (!n) return; this.setState({ act: (st.act + (e.key === 'ArrowDown' ? 1 : -1) + n) % n }, () => this.reveal()); }
    else if (e.key === 'Enter') { e.preventDefault(); this.pick(flat[st.act]); }
    else if (e.key === 'Tab') { e.preventDefault(); const ks = GROUPS.map(g => g[0]), i = ks.indexOf(st.scope); this.setState({ scope: ks[(i + (e.shiftKey ? -1 : 1) + ks.length) % ks.length], act: 0 }); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.props.onClose(); }
    else if (e.key === 'Home' && e.ctrlKey) { this.setState({ act: 0 }); }
  }
  reveal() { const el = this.listEl && this.listEl.querySelector('[aria-selected="true"]'); if (el) el.scrollIntoView({ block: 'nearest' }); }

  render() {
    const st = this.state, q = st.q.trim();
    const res = q ? search(q, st.scope) : this.starters();
    const flat = res.groups.flatMap(g => g.items), act = Math.min(st.act, Math.max(0, flat.length - 1));
    let k = -1;
    const scopeName = (GROUPS.find(g => g[0] === st.scope) || ['', 'All'])[1];
    return html`<div class="pal-veil" onClick=${() => this.props.onClose()}></div>
    <div class="pal glass" data-lit="1" role="dialog" aria-modal="true" aria-label="Search Apogee">
      <div class="pal-top">
        <label class="pal-field sunk" data-lit="1">
          <svg width="20" height="20" aria-hidden="true"><use href="#ic-search"></use></svg>
          <input ref=${n => (this.inp = n)} type="search" role="combobox" aria-expanded=${flat.length ? 'true' : 'false'} aria-controls="pal-list" aria-autocomplete="list"
            aria-activedescendant=${flat.length ? 'pal-o' + act : null} placeholder=${st.scope === 'all' ? 'Launches, craft, rockets, places, settings' : 'Search ' + scopeName.toLowerCase()}
            value=${st.q} autocomplete="off" spellcheck="false" enterkeyhint="go"
            onInput=${e => this.setState({ q: e.currentTarget.value, act: 0 })} onKeyDown=${e => this.onKey(e, flat, res)} />
          ${st.q ? html`<button class="pal-clr" aria-label="Clear" onClick=${() => { this.setState({ q: '', act: 0 }); this.inp && this.inp.focus(); }}><svg width="16" height="16" aria-hidden="true"><use href="#ic-close"></use></svg></button>` : null}
        </label>
        <button class="pal-cancel" onClick=${() => this.props.onClose()}>Cancel</button>
      </div>
      <div class="pal-scopes" role="tablist" aria-label="Search in">
        ${GROUPS.map(([g, label]) => html`<button role="tab" aria-selected=${st.scope === g ? 'true' : 'false'} class="lchip ${st.scope === g ? 'sunk on' : 'raised'}" data-lit="1" onClick=${() => { this.setState({ scope: g, act: 0 }); this.inp && this.inp.focus(); }}>${st.scope === g ? html`<span class="seam lit lchs"></span>` : null}${label}${q && res.counts[g] ? html`<span class="lchn">${res.counts[g] > 999 ? '999+' : res.counts[g]}</span>` : null}</button>`)}
      </div>
      <div class="pal-list" id="pal-list" role="listbox" aria-label="Results" ref=${n => (this.listEl = n)}>
        ${res.groups.map(g => html`<div class="pal-g" role="group" aria-label=${g.title}>
          <div class="mono pal-gh"><span>${g.title}</span>${g.clear ? html`<button class="pal-more" onClick=${() => { forgetRecents(); this.forceUpdate(); }}>Clear</button>` : g.total > g.items.length && st.scope === 'all' ? html`<button class="pal-more" onClick=${() => { this.setState({ scope: g.key, act: 0 }); this.inp && this.inp.focus(); }}>All ${g.total > 999 ? '999+' : g.total} ›</button>` : null}</div>
          ${g.items.map(r => { k++; const on = k === act, idx = k; return html`<div id=${'pal-o' + idx} role="option" aria-selected=${on ? 'true' : 'false'} class="pal-o ${on ? 'sunk' : ''}" data-lit=${on ? '1' : null} onClick=${() => this.pick(r)} onPointerMove=${() => { if (this.state.act !== idx) this.setState({ act: idx }); }}>
            <span class="pal-ic"><svg width="18" height="18" aria-hidden="true"><use href="#${r.icon || 'ic-search'}"></use></svg></span>
            <span class="lmid"><span class="lt">${marks(r.title, res.words).map(([t, m]) => (m ? html`<b class="pal-hit">${t}</b>` : t))}</span><span class="ls">${r.sub}</span></span>
            ${on ? html`<span class="pal-enter mono" aria-hidden="true">↵</span>` : null}
          </div>`; })}
        </div>`)}
        ${q && !flat.length ? html`<div class="lempty"><span class="sunk lsock"><svg width="22" height="22" aria-hidden="true"><use href="#ic-search"></use></svg></span><div class="lemt">Nothing for “${q}”${st.scope !== 'all' ? ' in ' + scopeName : ''}</div><div class="lemd">Try a rocket (Falcon 9), a craft (ISS, Hubble, a NORAD number), a pad (39A), a booster (B1088) or a setting (dark mode).</div>${st.scope !== 'all' ? html`<button class="raised key" data-lit="1" onClick=${() => this.setState({ scope: 'all' })}>Search everything</button>` : null}</div>` : null}
      </div>
      <div class="pal-foot mono" aria-hidden="true"><span>↑↓ move</span><span>↵ open</span><span>Tab scope</span><span>${isMac() ? '⌘' : 'Ctrl'} K</span>${q ? html`<span class="pal-ms">${res.total.toLocaleString()} in ${Math.max(1, Math.round(res.ms))} ms</span>` : null}</div>
      <div class="vh" role="status" aria-live="polite">${q ? (flat.length ? res.total + ' results' : 'No results') : ''}</div>
    </div>`;
  }
}
