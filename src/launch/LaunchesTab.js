// Launches: one schedule for every provider, and a mission page for each launch.
// Wide screens show the chosen launch's page beside the schedule (as Now and In orbit do); phones show the
// schedule and push the mission page over it, with Back to return.
// IXORA grammar throughout: raised means press, sunk means chosen, flush means content; seams carry state
// (lit = live, amber = hold, rose = failure, pearl = confirmed); no status dots; green only for what is live or on.
import { Component } from 'preact';
import { html } from '../proto/html.js';
import { allLaunches, recentLaunches, launchById, launchHistory, slipCount, scrubOf, calFeeds, onLaunches, launchesAt, liveCheckedAt,
  readWatch, onWatch, watch, unwatch, setWatch, movedInCalendar } from '../sky/launches';
import { getHome, onHome, askHome, HOME_WHY } from '../sky/passes';
import { fuzzyHas } from '../search/fuzzy.js';
// @ts-ignore plain JS shared with the data job
import { FAMILIES, seqOf as entrySeq } from './pack.mjs';
// @ts-ignore
import { eventTitle, eventSummary, eventTimes, eventLocation, vevent, calendar, googleTemplate, shortRocket, plainMission, SITE } from './ics.mjs';
import { Drum, launchDayOn } from './LaunchDay.js';
import { gcalAvailable, gcalPut, gcalDelete, gcalHasToken } from './gcal.js';
import { go } from '../nav.js';
import { P as XP } from '../explore/links.js';

// a name that opens its Explore page (rocket, provider, pad, booster, station, programme)
const xl = (path, label, from) => (path ? html`<a class="xlink" href=${'#explore/' + path} onClick=${e => { e.preventDefault(); e.stopPropagation(); go({ tab: 'explore', path }, from); }}>${label}</a>` : label);

const p2 = n => String(n).padStart(2, '0');
const FAM = Object.fromEntries(FAMILIES);
const LIVE_ST = new Set(['In Flight']), DONE = new Set(['Success', 'Failure', 'Partial Failure']);
// Launch Library's precisions: SEC MIN HR (timed) · AM PM DAY (a day) · WK M Q1–Q4 H1 H2 Y FY DEC (vaguer)
const VAGUE = new Set(['WK', 'M', 'MON', 'Q1', 'Q2', 'Q3', 'Q4', 'QTR', 'H1', 'H2', 'Y', 'YEAR', 'FY', 'DEC']), DAYP = new Set(['DAY', 'AM', 'PM']);
// one clock everywhere: 24-hour, whatever the browser's language would pick (Now and the calendar already read that way)
const fmtT = (ms, o = {}) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...o });
const fmtD = (ms, o = {}) => new Date(ms).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', ...o });
const zoneT = (ms, tz) => { try { return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz }); } catch (e) { return ''; } };
const zoneN = (ms, tz) => { try { return (new Intl.DateTimeFormat([], { timeZone: tz, timeZoneName: 'short' }).formatToParts(new Date(ms)).find(x => x.type === 'timeZoneName') || {}).value || ''; } catch (e) { return ''; } };
const zoneD = (ms, tz) => { try { return new Date(ms).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz }); } catch (e) { return ''; } };

export function titleOf(l) { return plainMission(l) ? shortRocket(l.rocket || l.name.split('|')[0]) : l.mission; }
export function subOf(l) { const rk = shortRocket(l.rocket || ''), site = shortSite(l); return plainMission(l) ? [l.providerAbbr || l.provider, site].filter(Boolean).join(' · ') : [rk, site].filter(Boolean).join(' · '); }
export function shortSite(l) {
  const s = (l.site || '').split(',')[0].replace(/ Space Force Station| SFS| Space Force Base| SFB| Satellite Launch Center| Space Launch Site| Space Center| Cosmodrome| Launch Complex 1|Rocket Lab /g, '').replace(/People's Republic of China/, '').trim();
  return s || l.pad || '';
}
const glyphOf = l => (/starship/i.test(l.rocket || '') ? 'ic-starship' : l.crewed ? 'ic-station' : 'ic-rocket');

/** span to words: 2 d 4 h, 14 h 5 min, 12 min, 40 s */
function span(s) {
  s = Math.abs(s); const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
  if (d >= 2) return `${d} d ${h} h`; if (d === 1) return `1 d ${h} h`; if (h) return `${h} h ${m} min`; if (m) return `${m} min`; return `${Math.floor(s)} s`;
}

/** what the status means, honestly: word, seam, and the line under it */
export function statusOf(l, now) {
  const t = Date.parse(l.net), rem = (t - now) / 1000, st = l.status || '';
  if (st === 'In Flight') return { word: 'In flight', cut: 'lit', live: true };
  if (st === 'Success') return { word: 'Success', cut: 'pearl' };
  if (st === 'Failure') return { word: 'Failure', cut: 'rose' };
  if (st === 'Partial Failure') return { word: 'Partial failure', cut: 'rose' };
  // its time has passed and the source hasn't said how it went yet: not "upcoming", not a result either
  if (rem < -900 && l.prec !== 'DAY' && !VAGUE.has(l.prec) && !DAYP.has(l.prec) && st !== 'Hold') return { word: 'Result pending', cut: '', pending: true };
  if (st === 'Go' && rem < 3600) {
    if (l.prec === 'SEC' || l.prec === 'MIN') return { word: rem > -600 ? 'Go · final hour' : 'Go', cut: rem > -600 ? 'lit' : 'pearl', live: true };
    if (!VAGUE.has(l.prec)) return { word: 'Go', cut: 'pearl' };
  }
  const sc = scrubOf(l, now);
  if (sc) return { word: sc.kind === 'recycle' ? 'Recycled' : 'Scrubbed', cut: 'amb', scrub: sc };
  if (st === 'Hold') return { word: 'Hold', cut: 'amb' };
  if (VAGUE.has(l.prec)) return { word: 'Date not set', cut: '' };
  if (st === 'Go' && (l.prec === 'SEC' || l.prec === 'MIN')) return { word: 'Go', cut: 'pearl', live: false };
  if (st === 'Go') return { word: 'Go', cut: 'pearl' };
  if (st === 'TBC') return { word: 'To be confirmed', cut: '' };
  return { word: 'Not firm yet', cut: '' };
}

/** the time, as precisely as it is known and no more */
export function whenOf(l, now) {
  const t = Date.parse(l.net), rem = (t - now) / 1000;
  if (!isFinite(t)) return { big: '—', small: 'No date yet' };
  if (VAGUE.has(l.prec)) {
    const d = new Date(t), y = d.getUTCFullYear(), q = /^Q\d/.test(l.prec) ? l.prec.slice(1) : Math.floor(d.getUTCMonth() / 3) + 1;
    const big = l.prec === 'M' || l.prec === 'MON' ? d.toLocaleDateString([], { month: 'long', year: 'numeric', timeZone: 'UTC' })
      : l.prec === 'WK' ? 'Week of ' + fmtD(t, { timeZone: 'UTC' }) : /^Q/.test(l.prec) ? `Q${q} ${y}` : l.prec === 'H1' ? `First half ${y}` : l.prec === 'H2' ? `Second half ${y}`
      : l.prec === 'FY' ? `Fiscal ${y}` : l.prec === 'DEC' ? `${Math.floor(y / 10) * 10}s` : String(y);
    return { big, small: 'No earlier than · the day isn’t set', vague: true };
  }
  if (DAYP.has(l.prec)) return { big: fmtD(t, { timeZone: 'UTC' }), small: `No earlier than · ${l.prec === 'AM' ? 'in the morning, ' : l.prec === 'PM' ? 'in the afternoon, ' : ''}time not set yet`, day: true };
  return { big: fmtT(t), small: `${fmtD(t)}${l.prec === 'HR' ? ' · to the hour' : ''}`, rel: rem > 0 ? 'in ' + span(rem) : rem > -3600 ? 'T+' + span(rem) : span(rem) + ' ago' };
}

/** day groups for the schedule */
function dayLabel(l, now) {
  const t = Date.parse(l.net); if (VAGUE.has(l.prec)) return ['~later', 'Later · date not set'];
  const d = new Date(t), today = new Date(now), key = DAYP.has(l.prec) ? d.toISOString().slice(0, 10) : `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const dd = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(today.getFullYear(), today.getMonth(), today.getDate())) / 86400e3);
  const name = dd === 0 ? 'Today' : dd === 1 ? 'Tomorrow' : dd === -1 ? 'Yesterday' : '';
  return [key, (name ? name + ' · ' : '') + d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })];
}

// sun altitude (degrees) at a place and time: low-precision solar position, plenty for "is it twilight"
function sunAlt(lat, lon, ms) {
  const d = ms / 86400e3 - 10957.5, g = (357.529 + .98560028 * d) * Math.PI / 180, q = 280.459 + .98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * Math.PI / 180, e = (23.439 - 3.6e-7 * d) * Math.PI / 180;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24 * 15, ha = ((gmst + lon) * Math.PI / 180) - ra, la = lat * Math.PI / 180;
  return Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha)) * 180 / Math.PI;
}
function distBearing(a, b) {
  const R = 6371, r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2, km = 2 * R * Math.asin(Math.sqrt(h));
  const y = Math.sin(dLon) * Math.cos(b.lat * r), x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos(dLon);
  const brg = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360, dirs = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
  return { km, brg, dir: dirs[Math.round(brg / 45) % 8] };
}
const tStr = s => { const a = Math.abs(Math.round(s)), h = Math.floor(a / 3600), m = Math.floor(a % 3600 / 60), x = a % 60; return `T${s < 0 ? '−' : '+'}${h ? h + ':' : ''}${p2(m)}:${p2(x)}`; };

function download(name, text) {
  const b = new Blob([text], { type: 'text/calendar;charset=utf-8' }), a = document.createElement('a');
  a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
const fileName = l => (eventTitle(l).replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim() || 'Launch') + '.ics';
const seqOf = id => entrySeq(launchHistory(id));

// the ring (ring/Ring.js) is what Launches opens with; it comes in its own file, soon after the app has started. A device
// that can't draw it gets the list, which stays one press away for everyone
let Ring = null, ringP = null;
export const loadRing = () => ringP || (ringP = import('./ring/Ring.js').then(m => { Ring = m.Ring; }).catch(() => { ringP = null; throw new Error('ring'); }));
const ringWorks = (() => { let ok = null; return () => { if (ok === null) { try { const c = document.createElement('canvas').getContext('webgl2'); ok = !!c; c?.getExtension('WEBGL_lose_context')?.loseContext(); } catch (e) { ok = false; } } return ok; }; })();
// what the address says: the ring (#launches), the list (#launches/list) or one launch (#launch/<id>)
const readHash = () => ({ id: (location.hash.match(/^#launch\/([\w-]+)/) || [])[1] || null, list: /^#launches\/list/.test(location.hash) });
// a jump from search or the menu says which view it wants
function wants() { const o = {}; try { o.view = sessionStorage.getItem('apogee.lview'); sessionStorage.removeItem('apogee.lview'); o.feeds = sessionStorage.getItem('apogee.lsheet') === 'feeds'; sessionStorage.removeItem('apogee.lsheet'); } catch (e) { /* fine */ } return o; }

export class LaunchesTab extends Component {
  constructor(p) {
    super(p);
    const { id: h, list: l0 } = readHash(), w0 = wants(), v0 = w0.view || 'up', sh0 = w0.feeds ? { kind: 'feeds' } : null;
    this.state = { list: !!h || l0 || !!w0.view || !ringWorks(), ring: !!Ring, view: v0, fam: 'all', q: '', sel: h, open: !!h && v0 === 'up', sheet: sh0, wide: true, tick: 0, gbusy: false, home: getHome(), feedOpen: null, notify: (() => { try { return Notification.permission === 'granted' && localStorage.getItem('apogee.notify') === '1'; } catch (e) { return false; } })() };
  }
  componentDidMount() {
    try { if (!/^#launch/.test(location.hash) || (this.state.list && !this.state.sel && ringWorks())) history.replaceState(null, '', this.state.list && ringWorks() ? '#launches/list' : '#launches'); } catch (e) { /* fine */ }
    // the Now page's "Calendar…" key lands here with that launch's calendar sheet open
    try { const oc = sessionStorage.getItem('apogee.openCal'); if (oc) { sessionStorage.removeItem('apogee.openCal'); this.setState({ sel: oc, open: true, list: true, sheet: { kind: 'cal', id: oc } }); } } catch (e) { /* fine */ }
    this.offL = onLaunches(() => { this.setState({ tick: this.state.tick + 1, dataTick: (this.state.dataTick || 0) + 1 }); this.syncGoogle(); });
    this.offW = onWatch(() => this.setState({ tick: this.state.tick + 1 }));
    this.offH = onHome(() => this.setState({ home: getHome() }));
    if (!Ring && ringWorks()) loadRing().then(() => this.setState({ ring: true })).catch(() => this.toList(true));
    this.onHash = () => { const { id: h, list } = readHash(), w = wants(); if (h) { if (h !== this.state.sel || !this.state.list) this.setState({ sel: h, open: true, list: true }); return; }
      const l = list || !!w.view || w.feeds || !ringWorks(); this.pushed = false; this.setState({ list: l, open: false, ...(w.view ? { view: w.view, fam: 'all' } : {}), ...(w.feeds ? { sheet: { kind: 'feeds' } } : {}) }); if (l && !list && ringWorks()) try { history.replaceState(null, '', '#launches/list'); } catch (e) { /* fine */ } };
    addEventListener('hashchange', this.onHash);
    this.onPop = () => { if (/^#launch/.test(location.hash)) this.onHash(); };
    addEventListener('popstate', this.onPop);
    this.ro = new ResizeObserver(es => { const w = es[0].contentRect.width >= 900; if (w !== this.state.wide) this.setState({ wide: w }); });
    if (this.el) this.ro.observe(this.el);
    // redraw each second only when a ticking clock is on screen (a firm launch within a day, or in flight); otherwise every 15 s
    this.iv = setInterval(() => {
      const now = Date.now(), l = this.state.sel ? launchById(this.state.sel) : null, t = l ? Date.parse(l.net) : NaN;
      const ticking = !document.hidden && this.state.list && l && (l.status === 'In Flight' || ((l.prec === 'SEC' || l.prec === 'MIN') && Math.abs(t - now) < 86400e3)) && (this.state.wide || this.state.open);
      if (ticking || now - (this.lastTick || 0) > 15000) { this.lastTick = now; this.setState({ tick: this.state.tick + 1 }); }
    }, 1000);
    this.onKey = e => { if (e.key === 'Escape' && this.state.sheet) { this.setState({ sheet: null }); e.stopPropagation(); } };
    addEventListener('keydown', this.onKey, true);
  }
  componentWillUnmount() { this.offL && this.offL(); this.offW && this.offW(); this.offH && this.offH(); removeEventListener('hashchange', this.onHash); removeEventListener('popstate', this.onPop); removeEventListener('keydown', this.onKey, true); clearInterval(this.iv); this.ro && this.ro.disconnect(); }

  // a launch synced to Google Calendar moved: update it quietly if Google already let us in this session
  syncGoogle() {
    if (!gcalAvailable || !gcalHasToken()) return;
    for (const o of movedInCalendar()) if (o.w.cal === 'google') gcalPut(o.l, seqOf(o.id), { entry: launchHistory(o.id) }).then(() => setWatch(o.id, { calNet: o.l.net })).catch(() => {});
  }

  pick(id) {
    const wide = this.state.wide;
    this.setState({ sel: id, open: true, sheet: null });
    try { if (wide || this.pushed) history.replaceState(null, '', '#launch/' + id); else { history.pushState(null, '', '#launch/' + id); this.pushed = true; } } catch (e) { /* fine */ }
    if (this.mainEl) this.mainEl.scrollTop = 0;
  }
  back() { if (this.pushed) { this.pushed = false; history.back(); return; } if (ringWorks()) return this.toRing(); try { history.replaceState(null, '', '#launches'); } catch (e) {} this.setState({ open: false }); }
  // ring → one launch, ring → list, and home again
  fromRing(id) { this.at = id; try { history.pushState(null, '', '#launch/' + id); this.pushed = true; } catch (e) { /* fine */ } this.setState({ sel: id, open: true, list: true, view: 'up', sheet: null }); }
  toList(quiet, view) { try { if (quiet !== true) history.pushState(null, '', '#launches/list'); } catch (e) { /* fine */ } this.pushed = false; this.setState({ list: true, open: false, ...(view ? { view, fam: 'all' } : {}) }); }
  toRing() { this.at = this.state.sel || this.at; try { history.pushState(null, '', '#launches'); } catch (e) { /* fine */ } this.pushed = false; this.setState({ list: false, open: false, sheet: null }); }

  toggleWatch(l) {
    if (readWatch()[l.id]) {
      const w = readWatch()[l.id];
      if (w.cal === 'google' && gcalAvailable) gcalDelete(l).catch(() => this.props.say && this.props.say('Couldn’t remove it from Google Calendar: remove it there'));
      unwatch(l.id); this.props.say && this.props.say(w.cal && w.cal !== 'google' ? 'Stopped watching. Remove it from your calendar too.' : 'Stopped watching');
      if (this.state.sheet && this.state.sheet.id === l.id) this.setState({ sheet: null });
    } else { watch(l); this.setState({ sheet: { kind: 'cal', id: l.id } }); }
  }
  async addGoogleSync(l) {
    this.setState({ gbusy: true });
    try { await gcalPut(l, seqOf(l.id), { entry: launchHistory(l.id) }); setWatch(l.id, { cal: 'google', calNet: l.net }); this.props.say && this.props.say('In your Google Calendar. It moves when the launch moves.'); }
    catch (e) { this.props.say && this.props.say('Google Calendar didn’t answer: ' + (e && e.message || 'try again')); }
    this.setState({ gbusy: false });
  }
  addIcs(l) { download(fileName(l), calendar([vevent(l, { seq: seqOf(l.id), entry: launchHistory(l.id) })], { single: true })); setWatch(l.id, { cal: 'ics', calNet: l.net }); }
  addTemplate(l) { const u = googleTemplate(l, { entry: launchHistory(l.id) }); if (u) open(u, '_blank', 'noopener'); setWatch(l.id, { cal: 'gtemplate', calNet: l.net }); }
  async notifyOn() {
    try { const p = await Notification.requestPermission(); const on = p === 'granted'; localStorage.setItem('apogee.notify', on ? '1' : '0'); this.setState({ notify: on }); if (!on) this.props.say && this.props.say('Notifications are off in your browser’s settings'); } catch (e) { this.props.say && this.props.say('This browser can’t show notifications'); }
  }
  share(l) {
    const url = SITE + '#launch/' + l.id, title = eventTitle(l);
    if (navigator.share) navigator.share({ title, url }).catch(() => {});
    else navigator.clipboard && navigator.clipboard.writeText(url).then(() => this.props.say && this.props.say('Link copied'));
  }

  // ------- the schedule -------
  rows(now) {
    const st = this.state, w = readWatch(), q = st.q.trim().toLowerCase();
    let src = st.view === 'res' ? recentLaunches().slice().sort((a, b) => Date.parse(b.net) - Date.parse(a.net)) : allLaunches().filter(l => !DONE.has(l.status) || now - Date.parse(l.net) < 3 * 3600e3);
    if (st.view === 'watch') { const ids = new Set(); src = src.filter(l => w[l.id]).concat(recentLaunches().filter(l => w[l.id])).filter(l => !ids.has(l.id) && ids.add(l.id)); }
    const famCounts = {}; for (const l of src) for (const f of l.families || []) famCounts[f] = (famCounts[f] || 0) + 1;
    if (st.fam !== 'all') src = src.filter(l => (l.families || []).includes(st.fam));
    // the same matching as global search: word starts, a slip or two in longer words ("falcn 9"), or the phrase inside a name
    if (q) src = src.filter(l => fuzzyHas([l.name, l.mission, l.rocket, l.provider, l.providerAbbr, l.pad, l.site, ...(l.customers || []), ...(l.program || [])].join(' '), q));
    return { src, famCounts };
  }

  renderRow(l, now, w) {
    const s = statusOf(l, now), wh = whenOf(l, now), sel = this.state.sel === l.id && (this.state.wide || this.state.open), watched = !!w[l.id];
    return html`<button class="${sel ? 'sunk' : 'raised'} row lrow" data-lit="1" aria-current=${sel ? 'true' : 'false'} onClick=${() => this.pick(l.id)}>
      <span class="seam ${s.cut} lcut" aria-hidden="true"></span>
      <svg class="lgl" width="20" height="20" aria-hidden="true"><use href="#${glyphOf(l)}"></use></svg>
      <span class="lmid"><span class="lt">${titleOf(l)}</span><span class="ls">${subOf(l)}${DONE.has(l.status) ? landedNote(l) : ''}</span></span>
      <span class="lrt"><span class="ltm">${wh.vague ? wh.big : wh.day ? html`<abbr title="No earlier than: the day is set, the time isn’t">NET</abbr>` : wh.big}</span><span class="mono lst ${s.cut === 'amb' ? 'lamb' : s.cut === 'rose' ? 'lrose' : s.live ? 'llive' : ''}">${DONE.has(l.status) || s.pending ? s.word : wh.rel && !VAGUE.has(l.prec) && l.prec !== 'DAY' && l.status !== 'Hold' ? wh.rel : s.word}</span></span>
      ${watched ? html`<span class="lwatch" title="Watching" aria-label="Watching"><svg width="14" height="14" aria-hidden="true"><use href="#ic-bell"></use></svg></span>` : null}
    </button>`;
  }

  schedule(now) {
    const st = this.state, w = readWatch(), { src, famCounts } = this.rows(now), moved = movedInCalendar();
    const nUp = allLaunches().filter(l => !DONE.has(l.status)).length, nW = Object.keys(w).length;
    const views = [['up', 'Upcoming', nUp], ['watch', 'Watching', nW], ['res', 'Results', recentLaunches().length]];
    const fams = FAMILIES.filter(([k]) => famCounts[k]);
    // groups by day
    const groups = []; let gk = null;
    for (const l of src) { const [k, label] = st.view === 'res' ? [new Date(l.net).toDateString(), dayLabel(l, now)[1]] : dayLabel(l, now); if (k !== gk) { groups.push({ label, items: [] }); gk = k; } groups[groups.length - 1].items.push(l); }
    if (st.view !== 'res') groups.sort((a, b) => (a.label.startsWith('Later') ? 1 : 0) - (b.label.startsWith('Later') ? 1 : 0));
    const at = launchesAt(), age = at ? (now - Date.parse(at)) / 60000 : 0;
    return html`<section class="lside" aria-label="Launch schedule">
      ${ringWorks() ? html`<button class="raised key lsec ltor" data-lit="1" onClick=${() => this.toRing()}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><ellipse cx="12" cy="14.500" rx="8.500" ry="4"/><path d="M8 13V7.500M12 14.500V4.500M16 13V8.500"/></svg>Back to the ring</button>` : null}
      <div class="lsub" role="tablist" aria-label="Schedule">
        ${views.map(([k, label, n]) => html`<button role="tab" aria-selected=${st.view === k ? 'true' : 'false'} class="lsubb ${st.view === k ? 'on' : ''}" onClick=${() => this.setState({ view: k, fam: 'all' })}>${label}<span class="lsubn">${n}</span><span class="seam ${st.view === k ? 'lit' : ''} lsubs" aria-hidden="true"></span></button>`)}
      </div>
      <label class="sunk osearch" data-lit="1"><svg width="20" height="20" aria-hidden="true"><use href="#ic-search"></use></svg><input type="search" placeholder="Filter this list" aria-label="Filter the launches in this list" value=${st.q} onInput=${e => this.setState({ q: e.currentTarget.value })} />${st.q ? html`<button class="lclr" aria-label="Clear search" onClick=${() => this.setState({ q: '' })}><svg width="16" height="16" aria-hidden="true"><use href="#ic-close"></use></svg></button>` : null}</label>
      ${fams.length > 1 ? html`<div class="lchips" role="group" aria-label="Show launches by">
        <button class="lchip ${st.fam === 'all' ? 'sunk on' : 'raised'}" data-lit="1" aria-pressed=${st.fam === 'all' ? 'true' : 'false'} onClick=${() => this.setState({ fam: 'all' })}>${st.fam === 'all' ? html`<span class="seam lit lchs"></span>` : null}All</button>
        ${fams.map(([k, n]) => html`<button class="lchip ${st.fam === k ? 'sunk on' : 'raised'}" data-lit="1" aria-pressed=${st.fam === k ? 'true' : 'false'} onClick=${() => this.setState({ fam: st.fam === k ? 'all' : k })}>${st.fam === k ? html`<span class="seam lit lchs"></span>` : null}${n}<span class="lchn">${famCounts[k]}</span></button>`)}
      </div>` : null}
      ${moved.length ? html`<div role="status" class="sunk lban" data-lit="1"><span class="seam amb" style="width:4px;height:18px;flex:0 0 auto"></span><span style="flex:1"><b>${moved.length === 1 ? titleOf(moved[0].l) + ' moved.' : moved.length + ' watched launches moved.'}</b> Your calendar still has the old time.</span><button class="lbanb" onClick=${() => { this.pick(moved[0].id); this.setState({ sheet: { kind: 'cal', id: moved[0].id } }); }}>Update</button></div>` : null}
      ${age > 180 ? html`<div role="status" class="sunk lban" data-lit="1"><span class="seam amb" style="width:4px;height:18px;flex:0 0 auto"></span><span style="flex:1"><b>Schedule is ${span(age * 60)} old.</b> Times may have moved since.</span></div>` : null}
      <div class="llist">
        ${groups.length ? groups.map(g => html`<div class="mono lday">${g.label}</div>${g.items.map(l => this.renderRow(l, now, w))}`) : this.empty()}
      </div>
      <button class="raised key lfeedk" data-lit="1" onClick=${() => this.setState({ sheet: { kind: 'feeds' } })}><svg width="18" height="18" aria-hidden="true"><use href="#ic-calendar"></use></svg>Put a schedule in your calendar</button>
    </section>`;
  }
  empty() {
    const st = this.state;
    if (st.view === 'watch') return html`<div class="lempty"><span class="sunk lsock"><svg width="22" height="22" aria-hidden="true"><use href="#ic-bell"></use></svg></span><div class="lemt">No launches watched yet</div><div class="lemd">Watch a launch to get it in your calendar, reminders, and a note here whenever it moves.</div><button class="raised key" data-lit="1" onClick=${() => this.setState({ view: 'up' })}>Open the schedule</button></div>`;
    if (st.q) return html`<div class="lempty"><span class="sunk lsock"><svg width="22" height="22" aria-hidden="true"><use href="#ic-search"></use></svg></span><div class="lemt">Nothing matches “${st.q}”</div><div class="lemd">Try a rocket (Falcon 9), a provider (Rocket Lab) or a pad (39A).</div><button class="raised key" data-lit="1" onClick=${() => this.setState({ q: '', fam: 'all' })}>Clear the search</button></div>`;
    if (!allLaunches().length) return html`<div class="lempty"><span class="sunk lsock"><svg width="22" height="22" aria-hidden="true"><use href="#ic-rocket"></use></svg></span><div class="lemt">The schedule hasn’t loaded</div><div class="lemd">Apogee couldn’t reach its launch data. It tries again on its own.</div></div>`;
    return html`<div class="lempty"><div class="lemd">Nothing here.</div></div>`;
  }

  // ------- the mission page -------
  page(l, now) {
    const st = this.state, s = statusOf(l, now), wh = whenOf(l, now), t = Date.parse(l.net), rem = (t - now) / 1000, w = readWatch()[l.id], tm = eventTimes(l);
    const firm = l.prec === 'SEC' || l.prec === 'MIN', vid = (l.vids || [])[0], hist = launchHistory(l.id), nSlip = slipCount(l.id);
    const live = liveCheckedAt(l.id);
    // the clock: ticking only when the time is firm; to the hour as "about"; a day or vaguer as a date
    const isHold = l.status === 'Hold' && !s.scrub;
    let clock;
    if (isHold) clock = html`<div class="lcd lcdh"><span class="lcdw">Hold</span></div><div class="lcdsub">Was T−0 ${fmtT(t)}. A new time follows when the team sets it.</div>`;
    else if (DONE.has(l.status)) clock = html`<div class="lcd"><span class="lcdw">${s.word}</span></div><div class="lcdsub">${fmtD(t)} · ${fmtT(t)}${l.failreason ? ' · ' + l.failreason : ''}</div>`;
    else if (rem <= 0 && (l.status === 'In Flight' || (firm && rem > -3 * 3600))) { const a = -rem; clock = html`<div class="lcd" aria-label=${'T plus ' + span(a)}><span class="lcdu">T+</span>${Math.floor(a / 3600) ? html`<span>${Math.floor(a / 3600)}</span><span class="lcdu">h</span>` : null}<span>${p2(Math.floor(a % 3600 / 60))}</span><span class="lcdu">m</span><span>${p2(Math.floor(a % 60))}</span><span class="lcdu">s</span></div><div class="lcdsub">${l.status === 'In Flight' ? 'In flight' : 'Past T−0: waiting for confirmation'}</div>`; }
    else if (firm) { const d = Math.floor(rem / 86400), h = Math.floor(rem % 86400 / 3600), m = Math.floor(rem % 3600 / 60), x = Math.floor(rem % 60);
      clock = html`<div class="lcd" aria-label=${'T minus ' + span(rem)}><span class="lcdu">T−</span>${d ? html`<span>${d}</span><span class="lcdu">d</span>` : null}<span>${d ? p2(h) : h}</span><span class="lcdu">h</span><span>${p2(m)}</span><span class="lcdu">m</span>${!d ? html`<span>${p2(x)}</span><span class="lcdu">s</span>` : null}</div><div class="lmin" aria-hidden="true"><span style=${'transform:scaleX(' + (1 - (now / 1000 % 60) / 60).toFixed(3) + ')'}></span></div>`; }
    else if (l.prec === 'HR') clock = html`<div class="lcd"><span class="lcdu">about</span><span>${span(rem).replace(/ min$/, '').replace(' h', '').split(' ')[0]}</span><span class="lcdu">${rem > 172800 ? 'days' : 'h'}</span></div><div class="lcdsub">Known to the hour: the countdown starts when the time is set to the minute.</div>`;
    else clock = html`<div class="lcd lcdd"><span class="lcdw">${wh.big}</span></div><div class="lcdsub">${wh.small}</div>`;
    const home = st.home, db = home && l.lat != null ? distBearing(home, { lat: l.lat, lon: l.lon }) : null;
    const sunPad = l.lat != null && isFinite(t) && !VAGUE.has(l.prec) && l.prec !== 'DAY' ? sunAlt(l.lat, l.lon, t) : null;
    const twilight = sunPad != null && sunPad < -4 && sunPad > -16;
    const b = (l.boosters || []);
    return html`<section class="lmain" ref=${n => (this.mainEl = n)} aria-label=${'Launch: ' + eventTitle(l)}>
      ${!st.wide ? html`<button class="lback" onClick=${() => this.back()} aria-label="Back"><svg width="18" height="18" aria-hidden="true" style="transform:rotate(90deg)"><use href="#ic-chev"></use></svg>Launches</button>` : null}
      <div class="mono" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><svg width="16" height="16" aria-hidden="true"><use href="#${glyphOf(l)}"></use></svg>${xl(XP.company(l), l.providerAbbr && l.providerAbbr.length <= 6 ? l.providerAbbr : l.provider, titleOf(l))}${l.rocket ? ' · ' : ''}${l.rocket ? xl(XP.vehicle(l), shortRocket(l.rocket), titleOf(l)) : null}</div>
      <h1 class="lh1">${titleOf(l)}</h1>
      <div class="lsite">${plainMission(l) ? xl(XP.company(l), l.provider, titleOf(l)) : xl(XP.vehicle(l), shortRocket(l.rocket), titleOf(l))}${l.pad || shortSite(l) ? ' · ' : ''}${xl(XP.pad(l), [l.pad, shortSite(l)].filter(Boolean).join(', '), titleOf(l))}</div>
      <div class="lstat"><span class="seam ${s.cut}" style="width:4px;height:16px;flex:0 0 auto"></span><span class="mono" style="color:var(--ink);font-weight:500">${s.word}</span><span class="lstd">${DONE.has(l.status) ? (l.statusName || '') : l.status === 'In Flight' ? 'Lifted off ' + fmtT(t) : isHold ? (l.statusName || 'On hold') : s.scrub ? [s.scrub.why ? s.scrub.why.replace(/\.$/, '') : '', wh.small].filter(Boolean).join(' · ') : [l.statusName && l.statusName.toLowerCase() !== s.word.toLowerCase() ? l.statusName : '', wh.small].filter(Boolean).join(' · ')}${live && now - live < 10 * 60e3 ? ' · checked live ' + span((now - live) / 1000) + ' ago' : ''}</span></div>
      <div class="lclock">${clock}</div>
      ${launchDayOn(l, now) && (l.timeline || []).length ? html`<div class="mono" style="margin:16px 0 8px">Launch day · drag the drum to look ahead</div><${Drum} l=${l} dark=${this.props.dark} />` : null}
      <div class="lacts">
        ${DONE.has(l.status) ? null : html`<span class=${w ? 'pfloor' : ''}><button class="raised key" data-lit="1" aria-pressed=${w ? 'true' : 'false'} onClick=${() => this.toggleWatch(l)}><svg width="18" height="18" aria-hidden="true" style="margin:-3px 6px -3px -4px;vertical-align:middle"><use href="#ic-bell"></use></svg>${w ? 'On your watch list' : 'Add to watch list'}</button></span>`}
        ${w && !DONE.has(l.status) ? html`<button class="raised key lsec" data-lit="1" onClick=${() => this.setState({ sheet: { kind: 'cal', id: l.id } })}><svg width="18" height="18" aria-hidden="true"><use href="#ic-calendar"></use></svg>${w.cal ? 'In your calendar' : 'Add to calendar'}</button>` : null}
        ${vid ? html`<a class="raised key lsec" data-lit="1" href=${vid.url} target="_blank" rel="noopener"><svg width="18" height="18" aria-hidden="true"><use href="#ic-play"></use></svg>${vid.live || l.live ? 'Watch live' : vid.start && Date.parse(vid.start) > now ? 'Webcast · ' + fmtT(Date.parse(vid.start)) : 'Webcast'}</a>` : null}
        ${this.props.openPath && l.lat != null ? html`<button class="raised key lsec" data-lit="1" onClick=${() => this.props.openPath(l.id, titleOf(l))}><svg width="18" height="18" aria-hidden="true"><use href="#ic-globe"></use></svg>Path on the globe</button>` : null}
        <button class="lens" data-lit="1" aria-label="Share this launch" title="Share" onClick=${() => this.share(l)}><span class="pr spec"></span><span class="gl"><svg class="hi" width="20" height="20" aria-hidden="true"><use href="#ic-share"></use></svg><svg class="ink" width="20" height="20" aria-hidden="true"><use href="#ic-share"></use></svg></span></button>
      </div>
      ${tm || !VAGUE.has(l.prec) ? html`<div class="sunk ltimes" data-lit="1">
        <div><div class="mono">Your time</div><div class="ltv">${DAYP.has(l.prec) || VAGUE.has(l.prec) ? fmtD(t, { timeZone: 'UTC' }) : fmtT(t)}</div><div class="ltd">${DAYP.has(l.prec) || VAGUE.has(l.prec) ? 'time not set' : fmtD(t)}</div></div>
        <div><div class="mono">At the pad</div><div class="ltv">${DAYP.has(l.prec) || VAGUE.has(l.prec) ? zoneD(t, l.tz || 'UTC') : zoneT(t, l.tz || 'UTC')}</div><div class="ltd">${DAYP.has(l.prec) || VAGUE.has(l.prec) ? '' : zoneD(t, l.tz || 'UTC') + ' · ' + zoneN(t, l.tz || 'UTC')}</div></div>
        <div><div class="mono">UTC</div><div class="ltv">${DAYP.has(l.prec) || VAGUE.has(l.prec) ? '—' : new Date(t).toISOString().slice(11, 16)}</div><div class="ltd">${isFinite(Date.parse(l.winStart)) && l.winStart !== l.winEnd && !VAGUE.has(l.prec) && l.prec !== 'DAY' ? 'window ' + fmtT(Date.parse(l.winStart)) + '–' + fmtT(Date.parse(l.winEnd)) : 'instantaneous'}</div></div>
      </div>` : null}
      ${l.probability != null || l.weather ? html`<div class="lfact"><span class="mono">Weather</span><span>${l.probability != null ? html`<b>${l.probability}% go</b>` : null}${l.weather ? (l.probability != null ? ' · ' : '') + l.weather : ''}</span></div>` : null}
      ${hist && hist.seen.length > 1 ? this.slips(l, hist, nSlip) : null}
      ${(l.timeline || []).length ? this.plan(l, now) : null}
      ${this.vehicle(l, b)}
      ${l.missionDesc && l.missionDesc !== 'Details TBD.' || l.orbitName || (l.customers || []).length ? html`<div class="lblock"><div class="mono lbh">Mission</div>
        ${l.missionDesc && l.missionDesc !== 'Details TBD.' ? html`<p class="lp">${l.missionDesc}</p>` : null}
        <div class="lkv">${l.orbitName && l.orbitName !== 'Unknown' ? html`<div><span class="mono">Orbit</span><span>${l.orbitName}</span></div>` : null}${l.missionType && l.missionType !== 'Unknown' ? html`<div><span class="mono">Kind</span><span>${l.missionType}</span></div>` : null}${(l.customers || []).length ? html`<div><span class="mono">For</span><span>${l.customers.join(', ')}</span></div>` : null}${(l.program || []).length ? html`<div><span class="mono">Programme</span><span>${l.program.map((pr, i) => html`${i ? ', ' : ''}${xl(XP.program(pr), pr, titleOf(l))}`)}</span></div>` : null}</div></div>` : null}
      <div class="lblock"><div class="mono lbh">Pad</div>
        <div class="lkv"><div><span class="mono">Pad</span><span>${l.pad ? xl(XP.pad(l), l.pad, titleOf(l)) : '—'}</span></div><div><span class="mono">Site</span><span>${l.site || '—'}</span></div>
        ${l.counts ? html`<div><span class="mono">This year</span><span>${l.counts.padYear ? `The pad’s ${ord(l.counts.padYear)} launch · ` : ''}${l.counts.orbitalYear ? `${ord(l.counts.orbitalYear)} orbital attempt worldwide` : ''}</span></div>` : null}
        ${l.padTurnaround ? html`<div><span class="mono">Turnaround</span><span>${span(l.padTurnaround)} since the pad last flew</span></div>` : null}</div>
        ${db ? html`<div class="sunk lhome" data-lit="1"><span class="seam ${db.km < 900 ? 'lit' : 'pearl'}" style="width:4px;height:30px;flex:0 0 auto"></span><span><b>${Math.round(db.km).toLocaleString()} km from home</b>, to the ${db.dir}. ${db.km < 120 ? 'Close enough to hear it and see it climb.' : db.km < 900 && !DONE.has(l.status) ? `If it’s clear you may see it rise low in the ${db.dir}${sunPad != null && sunPad < -6 ? ', bright against the night sky' : ''}.` : 'Too far to see from home: watch the webcast.'}</span></div>`
          : !DONE.has(l.status) ? html`<button class="raised key lsec" data-lit="1" onClick=${() => { this.props.say && this.props.say('Finding your location\u2026'); askHome().then(r => { if (this.props.say) this.props.say(r === 'ok' ? 'Home set. Visibility from home is on.' : HOME_WHY[r]); }); }}><svg width="18" height="18" aria-hidden="true"><use href="#ic-target"></use></svg>Can I see it from home?</button>` : null}
        ${twilight && !DONE.has(l.status) ? html`<div class="lfact"><span class="mono">Twilight</span><span>The sun is ${Math.round(-sunPad)}° below the horizon at the pad at liftoff, so the plume can catch sunlight high up and glow (the “jellyfish”) for people under a dark sky.</span></div>` : null}
      </div>
      ${(l.updates || []).length ? html`<div class="lblock"><div class="mono lbh">Latest note</div>${l.updates.slice(0, 2).map(u => html`<div class="lnote"><p class="lp">${u.text}</p><div class="mono">${fmtD(Date.parse(u.t))}${u.by ? ' · ' + u.by : ''} · Launch Library${u.url ? html` · <a href=${u.url} target="_blank" rel="noopener">source</a>` : null}</div></div>`)}</div>` : null}
      ${(l.vids || []).length + (l.links || []).length ? html`<div class="lblock"><div class="mono lbh">Links</div><div class="llinks">${[...(l.vids || []).map(v => ({ ...v, k: 'ic-play' })), ...(l.links || []).map(v => ({ ...v, k: 'ic-ext' }))].map(v => html`<a class="raised row llink" data-lit="1" href=${v.url} target="_blank" rel="noopener"><svg width="18" height="18" aria-hidden="true"><use href="#${v.k}"></use></svg><span class="lmid"><span class="lt">${v.title || v.who || 'Link'}</span><span class="ls">${[v.who, v.type].filter(Boolean).join(' · ')}</span></span><svg width="16" height="16" aria-hidden="true"><use href="#ic-ext"></use></svg></a>`)}</div></div>` : null}
    </section>`;
  }

  // the slip-o-meter: every T-0 this launch has had, on one engraved line
  slips(l, hist, n) {
    const pts = hist.seen.map(s => Date.parse(s[1])).filter(isFinite), a = Math.min(...pts), b = Math.max(...pts), span0 = Math.max(1, b - a);
    const first = Date.parse(hist.first), moved = (Date.parse(l.net) - first) / 86400e3;
    return html`<div class="lblock"><div class="mono lbh">Moves</div>
      <p class="lp" style="margin-bottom:10px"><b>${n ? `Moved ${n} time${n > 1 ? 's' : ''}` : 'Not moved'}</b>${n ? ` · first aimed for ${fmtD(first)}${Math.abs(moved) >= 1 ? `, now ${Math.round(Math.abs(moved))} day${Math.round(Math.abs(moved)) === 1 ? '' : 's'} ${moved > 0 ? 'later' : 'earlier'}` : ''}` : ''}</p>
      <div class="lslip" role="img" aria-label=${`T-0 history: ${hist.seen.map(s => fmtD(Date.parse(s[1]))).join(', ')}`}>
        <span class="lslipl"></span>
        ${hist.seen.map((s, i) => { const x = (Date.parse(s[1]) - a) / span0, last = i === hist.seen.length - 1; return html`<span class="lslipb ${last ? 'now' : ''}" style=${'left:calc(' + (6 + x * 88).toFixed(2) + '%)'} title=${fmtD(Date.parse(s[1])) + ' · seen ' + fmtD(Date.parse(s[0]))}></span>`; })}
        <span class="mono lslipa">${fmtD(a)}</span><span class="mono lslipz">${fmtD(b)}</span>
      </div></div>`;
  }

  // the flight plan: engraved seam, flown part lit green, the next event raised
  plan(l, now) {
    const t0 = Date.parse(l.net), el = (now - t0) / 1000, firm = l.prec === 'SEC' || l.prec === 'MIN', running = firm && (l.status === 'In Flight' || l.status === 'Go' && el > -3600 || DONE.has(l.status));
    const ev = l.timeline, nextI = running ? ev.findIndex(e => e[0] > el) : -1;
    return html`<div class="lblock"><div class="mono lbh">Flight plan${running && l.status !== 'In Flight' && !DONE.has(l.status) ? ' · counting down' : ''}</div>
      <ol class="lplan">${ev.map((e, i) => { const done = running && (DONE.has(l.status) || e[0] <= el), next = i === nextI; return html`<li class="${done ? 'done' : ''} ${next ? 'next raised' : ''}" data-lit=${next ? '1' : null}>
        <span class="lpt mono">${tStr(e[0])}</span><span class="lpn"><b>${e[1]}</b>${e[2] ? html`<span>${e[2]}</span>` : null}</span>${firm ? html`<span class="lpc mono">${fmtT(t0 + e[0] * 1000)}</span>` : null}
      </li>`; })}</ol>
      <div class="mono lsrc" style="margin-top:6px">The plan as published; the flight itself may differ.</div></div>`;
  }

  vehicle(l, b) {
    const rs = l.rocketStats, sc = l.spacecraft || [];
    if (!b.length && !rs && !sc.length && !(l.crew || []).length) return null;
    return html`<div class="lblock"><div class="mono lbh">Vehicle</div>
      ${b.map(x => html`<div class="sunk lboost" data-lit="1"><span class="lbs">${x.serial ? xl(XP.booster(x.serial), x.serial, titleOf(l)) : 'Booster'}</span><span class="lmid"><span class="lt">${x.flight ? `${ord(x.flight)} flight` : 'Booster'}${x.turnaround ? ` · ${span(x.turnaround)} since its last` : ''}</span><span class="ls">${landingWords(x, l)}</span></span></div>`)}
      ${sc.map(x => html`<div class="sunk lboost" data-lit="1"><span class="lbs">${x.kind || 'Craft'}</span><span class="lmid"><span class="lt">${x.name || x.kind}</span><span class="ls">${x.dest ? html`To ${xl(XP.station(x.dest), x.dest, titleOf(l))}` : ''}</span></span></div>`)}
      ${(l.crew || []).length ? html`<div class="lkv"><div><span class="mono">Crew</span><span>${l.crew.map(c => c.name + (c.role ? ` (${c.role})` : '')).join(', ')}</span></div></div>` : null}
      ${rs ? html`<div class="lkv"><div><span class="mono">Rocket</span><span>${xl(XP.vehicle(l), shortRocket(l.rocket), titleOf(l))}: ${rs.launches ? `${rs.launches} launches, ${rs.ok} successful` : ''}${rs.streak ? ` · ${rs.streak} in a row` : ''}${rs.landings ? ` · ${rs.landings} landings` : ''}</span></div></div>` : null}
    </div>`;
  }

  // ------- sheets -------
  calSheet(l, now) {
    const entry = launchHistory(l.id), calOpts = { entry, now };
    const w = readWatch()[l.id] || {}, tm = eventTimes(l, calOpts), fam = (l.families || []).find(f => f !== 'other' && f !== 'crewed') || (l.families || [])[0] || 'all';
    const moved = w.cal && w.calNet && w.calNet !== l.net;
    const famName = FAM[fam] || 'Every';
    const pv = tm ? (() => { const st = tm.start, en = tm.end; return { day: new Date(st).toLocaleDateString([], { weekday: 'short' }).toUpperCase(), date: new Date(st).getDate(), when: tm.allDay ? 'All day' : `${fmtT(st)} – ${fmtT(en)}`, alarms: tm.firm ? ['10 min before', ...((l.vids || [])[0] && (l.vids[0].start) ? ['when the webcast starts'] : [])] : [] }; })() : null;
    return html`<div class="lveil" onClick=${() => this.setState({ sheet: null })}></div>
      <div class="glass lsheet" data-lit="1" role="dialog" aria-modal="true" aria-label=${'Calendar for ' + eventTitle(l)}>
        <div class="seam lgrab"></div>
        <div class="lshh"><div><div class="mono">${moved ? 'Moved since you added it' : 'Watching'}</div><div class="lsht">${titleOf(l)}</div></div><button class="lens" data-lit="1" aria-label="Close" onClick=${() => this.setState({ sheet: null })}><span class="pr spec"></span><span class="gl"><svg class="hi" width="20" height="20" aria-hidden="true"><use href="#ic-close"></use></svg><svg class="ink" width="20" height="20" aria-hidden="true"><use href="#ic-close"></use></svg></span></button></div>
        ${pv ? html`<div class="mono" style="margin:14px 0 6px">How it looks in your calendar</div>
          <div class="lcalpv" aria-hidden="true"><div class="lcald"><span>${pv.day}</span><b>${pv.date}</b></div><div class="lcalev"><span class="lcalbar"></span><div><div class="lcalt">${eventSummary(l, calOpts)}</div><div class="lcals">${pv.when} · ${eventLocation(l) || 'Launch'}</div>${pv.alarms.length ? html`<div class="lcals">Alerts ${pv.alarms.join(' and ')}</div>` : html`<div class="lcals">No alerts until the time is firm</div>`}</div></div></div>`
          : html`<div class="sunk lban" data-lit="1" style="margin-top:14px"><span class="seam" style="width:4px;height:18px;flex:0 0 auto"></span><span style="flex:1"><b>The date isn’t set yet.</b> It goes in a calendar once it’s known to the day; until then Apogee keeps watching it for you.</span></div>`}
        ${tm ? html`<div class="lopts">
          ${gcalAvailable ? html`<button class="raised row lopt" data-lit="1" disabled=${st_(this).gbusy} onClick=${() => this.addGoogleSync(l)}><span class="seam ${w.cal === 'google' ? 'lit' : ''} lcut"></span><svg width="20" height="20" aria-hidden="true"><use href="#ic-calendar"></use></svg><span class="lmid"><span class="lt">${w.cal === 'google' ? (moved ? 'Update Google Calendar' : 'In your Google Calendar') : 'Keep it in Google Calendar'}</span><span class="ls">Added to your own calendar, moved when the launch moves, removed if you stop watching</span></span></button>` : null}
          <button class="raised row lopt" data-lit="1" onClick=${() => this.addIcs(l)}><span class="seam ${w.cal === 'ics' && !moved ? 'lit' : moved && w.cal === 'ics' ? 'amb' : ''} lcut"></span><svg width="20" height="20" aria-hidden="true"><use href="#ic-down"></use></svg><span class="lmid"><span class="lt">${moved && w.cal === 'ics' ? 'Download the new time' : 'Apple Calendar, Outlook, others'}</span><span class="ls">${moved && w.cal === 'ics' ? 'Then delete the old one: Apple Calendar keeps both' : 'An .ics file for any calendar app. A copy: if it moves, Apogee tells you here'}</span></span></button>
          <button class="raised row lopt" data-lit="1" onClick=${() => this.addTemplate(l)}><span class="seam ${w.cal === 'gtemplate' && !moved ? 'lit' : moved && w.cal === 'gtemplate' ? 'amb' : ''} lcut"></span><svg width="20" height="20" aria-hidden="true"><use href="#ic-ext"></use></svg><span class="lmid"><span class="lt">${moved && w.cal === 'gtemplate' ? 'Open the new time in Google Calendar' : 'Google Calendar, one copy'}</span><span class="ls">Opens Google Calendar with the event filled in</span></span></button>
          <button class="raised row lopt" data-lit="1" onClick=${() => this.setState({ sheet: { kind: 'feeds', focus: fam } })}><span class="seam lcut"></span><svg width="20" height="20" aria-hidden="true"><use href="#ic-clock"></use></svg><span class="lmid"><span class="lt">Every ${famName === 'Every' ? '' : famName + ' '}launch, kept up to date</span><span class="ls">Subscribe once: every change shows up in your calendar by itself</span></span></button>
        </div>` : null}
        <div class="lnotify"><span class="lmid"><span class="lt">Remind me here</span><span class="ls">While Apogee is open: an hour and 10 minutes before, at liftoff, and if it moves</span></span>
          <button class="raised key lsec" data-lit="1" aria-pressed=${this.state.notify ? 'true' : 'false'} onClick=${() => (this.state.notify ? (localStorage.setItem('apogee.notify', '0'), this.setState({ notify: false })) : this.notifyOn())}>${this.state.notify ? 'On' : 'Turn on'}</button></div>
        <button class="lquiet" onClick=${() => this.toggleWatch(l)}>Stop watching</button>
      </div>`;
  }
  feedSheet(focus) {
    const feeds = calFeeds(), base = new URL('cal/', location.href.split('#')[0]).href, webcal = id => base.replace(/^https?:/, 'webcal:') + id + '.ics';
    const order = focus ? [...feeds.filter(f => f.id === focus), ...feeds.filter(f => f.id !== focus)] : feeds;
    const open_ = this.state.feedOpen || focus || 'all';
    return html`<div class="lveil" onClick=${() => this.setState({ sheet: null, feedOpen: null })}></div>
      <div class="glass lsheet" data-lit="1" role="dialog" aria-modal="true" aria-label="Launch calendars">
        <div class="seam lgrab"></div>
        <div class="lshh"><div><div class="mono">Calendars that keep themselves up to date</div><div class="lsht">Put a schedule in your calendar</div></div><button class="lens" data-lit="1" aria-label="Close" onClick=${() => this.setState({ sheet: null, feedOpen: null })}><span class="pr spec"></span><span class="gl"><svg class="hi" width="20" height="20" aria-hidden="true"><use href="#ic-close"></use></svg><svg class="ink" width="20" height="20" aria-hidden="true"><use href="#ic-close"></use></svg></span></button></div>
        <p class="lp" style="margin:10px 0 4px;color:var(--ink2)">Subscribe once and launches appear, move and update by themselves. Apogee refreshes them every hour. Apple Calendar checks as often as you set (choose every hour); Google checks on its own schedule, sometimes only once a day.</p>
        ${!feeds.length ? html`<div class="lemd" style="padding:12px 0">The calendars are built with the next schedule update.</div>` : null}
        <div class="lopts">${order.map(f => { const on = open_ === f.id; return html`<div class="${on ? 'sunk' : 'raised'} row lfeed" data-lit="1">
          <button class="lfeedh" aria-expanded=${on ? 'true' : 'false'} onClick=${() => this.setState({ feedOpen: on ? '_' : f.id })}><span class="seam ${on ? 'lit' : ''} lcut"></span><span class="lmid"><span class="lt">${f.id === 'all' ? 'Every launch' : f.name}</span><span class="ls">${f.n} coming up</span></span><svg width="16" height="16" aria-hidden="true" style=${on ? 'transform:rotate(180deg)' : ''}><use href="#ic-chev"></use></svg></button>
          ${on ? html`<div class="lfeedk2">
            <a class="raised key lsec" data-lit="1" href=${webcal(f.id)}>Apple · Outlook</a>
            <a class="raised key lsec" data-lit="1" href=${'https://calendar.google.com/calendar/render?cid=' + encodeURIComponent(webcal(f.id))} target="_blank" rel="noopener">Google</a>
            <button class="raised key lsec" data-lit="1" onClick=${() => navigator.clipboard && navigator.clipboard.writeText(base + f.id + '.ics').then(() => this.props.say && this.props.say('Calendar link copied: paste it into “Subscribe from web”'))}>Copy link</button>
          </div>` : null}
        </div>`; })}</div>
      </div>`;
  }

  render() {
    const now = Date.now(), st = this.state;
    if (!st.list) {
      const s = st.sheet && st.sheet.kind === 'cal' ? launchById(st.sheet.id) : null;
      return html`<div class="lwrap lring" ref=${n => { if (n && n !== this.el) { this.el = n; this.ro && this.ro.observe(n); } }}>
        ${Ring && st.ring ? html`<${Ring} dark=${!!this.props.dark} tick=${st.dataTick || 0} id=${this.at || null} onOpen=${id => this.fromRing(id)} onList=${v => this.toList(false, v)} onWatch=${l => this.toggleWatch(l)}
          onRocket=${(path, from) => go({ tab: 'explore', path }, from)} onFail=${() => this.toList(true)} />` : null}
        ${s ? this.calSheet(s, now) : null}
        ${st.sheet && st.sheet.kind === 'feeds' ? this.feedSheet(st.sheet.focus) : null}
      </div>`;
    }
    let l = st.sel ? launchById(st.sel) : null;
    if (!l && st.wide) l = allLaunches().find(x => !DONE.has(x.status) && !VAGUE.has(x.prec)) || allLaunches()[0] || null;
    const showPage = l && (st.wide || st.open), showList = st.wide || !st.open;
    const sheetL = st.sheet && st.sheet.kind === 'cal' ? launchById(st.sheet.id) : null;
    return html`<div class="lwrap ${st.wide ? 'wide' : ''}" ref=${n => { if (n && n !== this.el) { this.el = n; this.ro && this.ro.observe(n); } }}>
      ${showPage ? this.page(l, now) : null}
      ${showList ? this.schedule(now) : null}
      ${sheetL ? this.calSheet(sheetL, now) : null}
      ${st.sheet && st.sheet.kind === 'feeds' ? this.feedSheet(st.sheet.focus) : null}
    </div>`;
  }
}

const st_ = c => c.state;
function ord(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
function landedNote(l) { const d = ((l.boosters || [])[0] || {}).landing; if (!d || !d.attempt) return ''; return d.success === true ? (/catch|tower/i.test((d.kindAbbr || '') + (d.whereAbbr || '')) ? ' · caught' : ' · landed') : d.success === false ? ' · landing failed' : ''; }
function landingWords(x, l) {
  const d = x.landing; if (!d) return x.reused ? 'Flight-proven' : 'New booster';
  if (!d.attempt) return 'Expended: no landing this time';
  const catchy = /catch|tower/i.test((d.kindAbbr || '') + (d.whereAbbr || '') + (d.where || ''));
  if (catchy) return d.success === true ? 'Caught by the tower' : d.success === false ? 'Tower catch failed' : 'Tower catch attempt';
  const where = d.kindAbbr === 'RTLS' ? `back at ${d.where || d.whereAbbr}` : `on ${d.where || d.whereAbbr}${d.km ? `, ${Math.round(d.km)} km downrange` : ''}`;
  if (d.success === true) return `Landed ${where}`;
  if (d.success === false) return `Landing failed (${d.whereAbbr || 'landing'})`;
  return `Lands ${where}`;
}
