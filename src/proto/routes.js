// The tabs, the address bar, Back, search and the titles: moving around the app.
// Mixed into Logic (logic.js): `this` is the app.
import { launchById } from '../sky/launches';
import { needCatalog } from '../sky/catalog';
import { getHome } from '../sky/passes';
import { canInstall, install, isInstalled } from '../app-update';
import { themePref, setTheme } from '../theme';
import { setHome } from '../sky/passes';
import { setHash, emitRoute, explorePath } from '../nav.js';
import { titleOf as launchTitle } from '../launch/LaunchesTab.js';
import { ROOT_HASH, SCROLLERS } from './shared.js';

export default {
  // the tab's title says where you are (tabs, bookmarks, history and shared links all read it): the page's own heading, then the section
  setTitle() {
    const tab = this.state.tab || 'now', sec = { launches: 'Launches', orbit: 'In orbit', explore: 'Explore' }[tab];
    let t = 'Apogee';
    if (sec) {
      let sub = '';
      if (tab === 'orbit') { const id = String(this.state.osel || ''); const o = id && id !== 'none' && !id.startsWith('L:') && !id.startsWith('g:') && id !== 'stl' && (this.OB || []).find(x => x.id === id); sub = o ? o.name : ''; }
      else if ((tab === 'launches' && location.hash.startsWith('#launch/')) || (tab === 'explore' && location.hash.length > 9)) { const hs = this.rootEl ? [...this.rootEl.querySelectorAll('.lmain h1, .lside h1, .xwrap h1, .xh .h-pn h1')] : []; const h = hs.find(e => e.offsetParent !== null && e.textContent.trim() && getComputedStyle(e).visibility !== 'hidden'); sub = h ? h.textContent.trim().replace(/\s+/g, ' ') : ''; }
      t = (sub && sub !== sec ? sub + ' \u00b7 ' : '') + sec + ' \u00b7 Apogee';
    }
    if (document.title !== t) document.title = t;
  },
  openPath(id, from) {
    needCatalog(); this.needTex();
    if ((this.state.tab || 'now') !== 'orbit') { this.saveTab(); this.setState({ ret: { tab: this.state.tab || 'now', hash: location.hash, scroll: this.scrollSnap(), label: from || this.placeLabel() } }); }
    this.lpS = null; this.setState({ tab: 'orbit', osel: 'L:' + id, follow: false, ddOpen: false }); setHash('#orbit'); this.lpFly = true; this.scrollTop(); this.gKick();
  },
  // ---- moving around: tabs remember their place, jumps across tabs remember the way back ----
  scrollSnap() { const out = {}, r = this.rootEl; if (!r) return out; for (const sel of SCROLLERS) { const el = r.querySelector(sel); if (el && el.scrollTop) out[sel] = el.scrollTop; } return out; },
  restoreScroll(snap) { const go = () => { const r = this.rootEl; if (!r) return; for (const sel of SCROLLERS) { const el = r.querySelector(sel); if (el) el.scrollTop = (snap && snap[sel]) || 0; } }; requestAnimationFrame(() => { go(); requestAnimationFrame(go); setTimeout(go, 120); }); },
  scrollTop(smooth) { const r = this.rootEl; if (!r) return; for (const sel of SCROLLERS) { const el = r.querySelector(sel); if (el && el.scrollTop) { if (smooth && this.motionOn()) el.scrollTo({ top: 0, behavior: 'smooth' }); else el.scrollTop = 0; } } },
  saveTab() { const t = this.state.tab || 'now'; this.stacks[t] = { hash: location.hash, scroll: this.scrollSnap() }; },
  placeLabel() {
    const t = this.state.tab || 'now', h = location.hash;
    if (t === 'launches') { const m = h.match(/^#launch\/([\w-]+)/), l = m && launchById(m[1]); return l ? launchTitle(l) : 'Launches'; }
    if (t === 'explore') { const m = h.match(/^#explore\/([a-z]+)\/(.+)$/), o = m && this.lazy.model && this.lazy.model.get(m[1], decodeURIComponent(m[2])); return o ? (o.short || o.name) : 'Explore'; }
    if (t === 'orbit') { const o = this.orbObjs().find(x => x.id === this.state.osel); return o ? o.name : 'In orbit'; }
    return 'Now';
  },
  // a tab key: another tab opens where you left it; the same tab again goes back to its start and its top
  tabGo(id) {
    const cur = this.state.tab || 'now';
    if (id === cur) {
      const root = ROOT_HASH[id], here = location.hash;
      if ((id === 'launches' && here !== '#launches' && /^#launch/.test(here)) || (id === 'explore' && here !== '#explore' && /^#explore/.test(here))) { setHash(root); try { dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) {} emitRoute(); this.stacks[id] = null; }
      if (id === 'now' && this.state.sel) this.setState({ sel: null });
      this.scrollTop(true); return;
    }
    this.saveTab(); if (id === 'explore') this.loadExplore();
    if (id === 'now' || id === 'orbit') { needCatalog(); this.needTex(); }
    const s = this.stacks[id];
    setHash(s ? s.hash : ROOT_HASH[id]);
    if (this.state.more) this.closeMore({ returnFocus: false });
    this.setState({ tab: id, ret: null });
    if (s) this.restoreScroll(s.scroll); else this.restoreScroll(null);
  },
  // go() from anywhere: a launch, an Explore page, a craft on the globe
  navGo(to, from) {
    const cur = this.state.tab || 'now', dest = to.tab || cur, cross = dest !== cur;
    const ret = cross ? { tab: cur, hash: location.hash, scroll: this.scrollSnap(), label: from || this.placeLabel() } : this.state.ret;
    if (cross) this.saveTab();
    if (dest === 'explore') this.loadExplore();
    if (dest === 'now' || dest === 'orbit') { needCatalog(); this.needTex(); }
    if (dest === 'launches') { setHash(to.launch ? '#launch/' + to.launch : '#launches', !cross); if (!cross) try { dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) {} }
    else if (dest === 'explore') { setHash(explorePath(to.path || ''), true); if (!cross) emitRoute(); }
    else if (dest === 'orbit') { setHash('#orbit'); }
    else setHash('');
    if (dest === 'orbit' && to.osel && String(to.osel).startsWith('L:')) { this.setState({ ret }); return this.openPath(to.osel.slice(2), from); }
    if (this.state.more) this.closeMore({ returnFocus: false });
    const patch = { tab: dest, ret, pal: false };
    if (dest === 'orbit' && to.osel) { Object.assign(patch, { osel: to.osel, follow: false, ddOpen: false }); if (this.gv) { this.gv.fly = !(to.osel === 'stl' || String(to.osel).startsWith('g:')); this.gv.touch = performance.now(); } }
    if (dest === 'now' && to.sel !== undefined) patch.sel = to.sel;
    this.setState(patch, () => { if (dest === 'orbit' && to.cat != null) this.pickCat(to.cat); this.gKick(); });
    if (cross || dest === 'explore') this.restoreScroll(null);
  },
  backRet() {
    const r = this.state.ret; if (!r) return;
    if (r.tab === 'now' || r.tab === 'orbit') { needCatalog(); this.needTex(); }
    this.saveTab(); setHash(r.hash || ROOT_HASH[r.tab]);
    this.setState({ tab: r.tab, ret: null });
    if (r.tab === 'launches') try { dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) {}
    if (r.tab === 'explore') emitRoute();
    this.restoreScroll(r.scroll);
  },
  loadExplore() {
    if (!this.lazyP) this.lazyP = {};
    return this.lazyP.ex || (this.lazyP.ex = Promise.all([import('../explore/Explore.js'), import('../explore/model.js')]).then(([v, m]) => { this.lazy.Explore = v.Explore; this.lazy.model = m; this.forceUpdate(); }).catch(() => { this.lazyP.ex = null; }));
  },
  loadSearch() {
    if (!this.lazyP) this.lazyP = {};
    return this.lazyP.s || (this.lazyP.s = Promise.all([import('../search/Palette.js'), import('../search/engine.js')]).then(([v, e]) => { this.lazy.Palette = v.Palette; this.lazy.engine = e; this.forceUpdate(); }).catch(() => { this.lazyP.s = null; }));
  },
  palOrigin() {
    const p = this.palPress, r = this.rootEl, fresh = p && performance.now() - p.t < 1500 && p.el.isConnected;
    const el = fresh ? p.el : r && [...r.querySelectorAll('[data-pal]')].find(x => { const b = x.getBoundingClientRect(); return b.width && b.height && b.bottom > 0 && b.top < innerHeight; });
    this.palPress = null; if (!el) return null;
    const b = el.getBoundingClientRect(); return { el, x: b.left, y: b.top, w: b.width, h: b.height, r: Math.min(b.height / 2, parseFloat(getComputedStyle(el).borderTopLeftRadius) || 12) };
  },
  openPal(scope) {
    needCatalog();
    if (!this.state.pal) this.palFrom = this.palOrigin();
    if (this.state.more) this.closeMore({ returnFocus: false });
    if (!this.lazy.engine) { this.setState({ pal: true, palScope: scope || 'all' }); this.loadSearch().then(() => { if (this.state.pal) this.openPal(scope); }); return; }
    const setAppRecords = this.lazy.engine.setAppRecords;
    const tp = themePref(), home = getHome();
    // pages and settings the palette can reach; everything else it indexes itself
    setAppRecords([
      ['Now', 'Page · next launch, this week, tonight over home', 'ic-clock', () => this.tabGo('now'), 'home countdown'],
      ['Launches', 'Page · the schedule for every provider', 'ic-calendar', () => this.tabGo('launches'), 'schedule upcoming'],
      ['Watching', 'Launches · the launches you watch', 'ic-bell', () => { try { sessionStorage.setItem('apogee.lview', 'watch'); } catch (e) {} this.navGo({ tab: 'launches' }); }, 'watch list alerts'],
      ['Results', 'Launches · how recent launches went', 'ic-check', () => { try { sessionStorage.setItem('apogee.lview', 'res'); } catch (e) {} this.navGo({ tab: 'launches' }); }, 'past outcomes history'],
      ['Put a schedule in your calendar', 'Launches · subscribe to a calendar that moves', 'ic-calendar', () => { try { sessionStorage.setItem('apogee.lsheet', 'feeds'); } catch (e) {} this.navGo({ tab: 'launches' }); }, 'ics google apple outlook subscribe feed'],
      ['In orbit', 'Page · the globe and everything on it', 'ic-globe', () => this.tabGo('orbit'), 'globe satellites map'],
      ['Explore', 'Page · vehicles, stations, missions, companies', 'ic-explore', () => this.tabGo('explore'), 'catalogue'],
      ['Light mode', 'Appearance' + (tp === 'light' ? ' · on' : ''), 'ic-sun', () => setTheme('light'), 'theme day bright'],
      ['Dark mode', 'Appearance' + (tp === 'dark' ? ' · on' : ''), 'ic-moon', () => setTheme('dark'), 'theme night black'],
      ['Match system', 'Appearance' + (tp === 'auto' ? ' · on' : ''), 'ic-auto', () => setTheme('auto'), 'theme auto automatic'],
      ['Sound', 'Settings · levels, kinds of sound, haptics', 'ic-sound', () => this.setState({ snd: true }), 'audio volume mute haptics vibration settings preferences silent'],
      [home ? 'Forget home location' : 'Set home location', 'Settings · for passes over you', 'ic-pin', () => { if (home) { setHome(null); this.say('Home forgotten. Passes are off until you set it again.'); } else this.homeFlow(); }, 'location passes home'],
      ['Ambient view', 'Full screen, the countdown and the globe', 'ic-ambient', () => this.enterAmb(), 'fullscreen tv kiosk'],
      ['About & sources', 'Where the data comes from, shortcuts, version', 'ic-info', () => this.openAbout(), 'credits data licence help keyboard shortcuts'],
      // install is always findable: the browser's own prompt where it has one, otherwise how to do it in this browser
      ...(isInstalled() ? [] : [['Install Apogee', canInstall() ? 'Its own window, updates itself' : 'How to add it to your home screen or dock', 'ic-down', () => { if (canInstall()) install(); else this.say(/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform || '') && navigator.maxTouchPoints > 1) ? 'In Safari: tap Share, then Add to Home Screen.' : /Safari/.test(navigator.userAgent) && !/Chrome|Chromium|Edg/.test(navigator.userAgent) ? 'In Safari: File \u2192 Add to Dock.' : 'Use your browser\u2019s menu: Install app (or Add to home screen).', 7000); }, 'app pwa home screen dock offline download']]),
    ].map(([title, sub, icon, run, kw]) => ({ group: 'settings', kind: 'action', title, sub, icon, run, w: 3, keys: [[title, 1], [sub, 0.35], [kw || '', 0.5]] })));
    this.setState({ pal: true, palScope: scope || 'all' });
  },
  // the doorway: the chosen tab sinks into the page, a seam runs along the lip and a prism falls through
  placeDoor() {
    const root = this.rootEl; if (!root) return;
    root.querySelectorAll('.xhead, .xbar').forEach(box => {
      const b = box.querySelector('button[aria-current="page"]'); if (!b || !b.offsetWidth) return;
      const r0 = box.getBoundingClientRect(), r = b.getBoundingClientRect(), up = box.classList.contains('xbar');
      // the rail (tablets, phones on their side) stands upright: its doorway opens sideways into the page
      const vert = up && r0.height > r0.width * 1.5;
      const dx = Math.round(r.left - r0.left), dw = Math.round(vert ? r0.right - r.left : r.width), dy = Math.round(r.top - r0.top);
      const was = box._dx, idx = [...b.parentNode.querySelectorAll('button')].filter(x => x.closest('.xhead, .xbar') === box).indexOf(b);
      if (was === dx && box._dw === dw && box._dy === dy && box._vert === vert) return;
      const jump = box._idx == null ? 0 : Math.abs(idx - box._idx), dur = was == null || box._vert !== vert || !this.motionOn() ? 0 : Math.min(.42, .18 + .12 * jump);
      box.style.setProperty('--ddur', dur + 's'); box.style.setProperty('--dx', dx + 'px'); box.style.setProperty('--dw', dw + 'px');
      box.style.setProperty('--dy', vert ? dy + 'px' : up ? '0px' : dy + 'px'); box.style.setProperty('--dh', Math.round(vert ? r.height : up ? r.bottom - r0.top : r0.bottom - r.top) + 'px');
      box._dx = dx; box._dw = dw; box._dy = dy; box._idx = idx; box._vert = vert;
      if (vert) return;
      // the prism that falls from this doorway lives under the page content, so it is placed against the content area
      const pr = root.querySelector(up ? '.dwb' : '.dwt'), area = pr && pr.parentNode.getBoundingClientRect();
      if (pr) { pr.style.setProperty('--ddur', dur + 's'); pr.style.setProperty('--px', Math.round(r.left - area.left) + 'px'); pr.style.setProperty('--pw', dw + 'px'); }
      if (dur) { [box, pr].forEach(x => x && x.classList.add('dmove')); clearTimeout(box._dt); box._dt = setTimeout(() => [box, pr].forEach(x => x && x.classList.remove('dmove')), dur * 1000 + 160); }
    });
  },
};
