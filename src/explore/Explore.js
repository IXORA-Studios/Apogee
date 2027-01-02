// Explore: the fourth tab. Everything behind the launches, in four shelves (Vehicles, Stations, Missions & science,
// Companies), and one page for every rocket, booster, station, mission, company and pad, all built from one template
// that matches the mission page (eyebrow, title, status seam, keys, facts, blocks). Every name links on.
// Routes: #explore · #explore/<shelf> · #explore/<kind>/<id>. Wide screens put "Coming up" and "Related" in a blade.
import { Component } from 'preact';
import { html } from '../proto/html.js';
import { SHELVES } from './catalog.js';
import { model, get, onModel, loadFleet, loadSatCounts, launchesOf, fleetOf, variantsOf, statsOf, records, starshipFlights, crewOf, satCount, shellsOf, deep, lifeRows, ladder, stationSpans, companyName, P } from './model.js';
import { go, onRoute, setHash, explorePath, openSearch } from '../nav.js';
import { statusOf, whenOf, titleOf, subOf } from '../launch/LaunchesTab.js';
import { launchById } from '../sky/launches';
import { needCatalog } from '../sky/catalog';
import { getHome } from '../sky/passes';
import { logo, hasLogo, hasMark, monogram, LOGO } from './logos.js';
import { KeepKey, wordFor } from '../keep/KeepKey.js';
import { Plate } from '../keep/NightStamp.js';
import { readBook, nights, wasThere, dropNight, onBook } from '../keep/store';
import { uiSound } from '../sound/engine';
import { Halls, hallsWork, hallPlace } from './halls/Halls.js';
import { companyFlights, flightsOf, onArchive, archiveIndex } from '../launch/archive.js';
// @ts-ignore plain JS shared with the data job
import { shortRocket } from '../launch/ics.mjs';

const DONE = new Set(['Success', 'Failure', 'Partial Failure']);
const KIND_ICON = { vehicle: 'ic-rocket', station: 'ic-station', mission: 'ic-mission', company: 'ic-company', pad: 'ic-pad', booster: 'ic-booster' };
const KIND_WORD = { vehicle: 'Vehicle', station: 'Station', mission: 'Mission', company: 'Company', pad: 'Launch pad', booster: 'Booster' };
const fmtN = n => (n == null ? '—' : Number(n).toLocaleString('en'));
const fmtD = (ms, o = {}) => new Date(ms).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric', ...o });
function span(s) {
  s = Math.abs(s); const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
  if (d >= 2) return `${d} d`; if (d === 1) return `1 d ${h} h`; if (h) return `${h} h ${m} min`; if (m) return `${m} min`; return `${Math.max(1, Math.floor(s))} s`;
}
function lightWords(s) {
  if (s < 1) return (s * 1000).toFixed(s < 0.01 ? 1 : 0) + ' ms';
  if (s < 60) return s.toFixed(s < 10 ? 2 : 1) + ' s';
  if (s < 3600) return Math.floor(s / 60) + ' min ' + Math.round(s % 60) + ' s';
  return Math.floor(s / 3600) + ' h ' + Math.floor(s % 3600 / 60) + ' min';
}
const GROUP_ICON = { Artemis: 'ic-moon', Constellations: 'ic-globe', Observatories: 'ic-telescope', 'Earth & Sun': 'ic-sun' };
export const glyph = o => (o.id === 'starship' ? 'ic-starship' : (o.kind === 'mission' && GROUP_ICON[o.group]) || KIND_ICON[o.kind] || 'ic-globe');
// whose logo a page or card shows: a company its own, a station with its own mark (Starlab) that, else its maker's
const brandOf = (o, own) => (o.kind === 'company' ? o.id : o.kind === 'station' && hasLogo(o.id) ? o.id : own ? null : o.co || null);
const parse = () => { const m = location.hash.match(/^#explore\/?(.*)$/); try { return m ? decodeURIComponent(m[1] || '') : ''; } catch { return ''; } };
const webURL = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x : null; } catch { return null; } };
function distKm(a, b) { const r = Math.PI / 180, h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); }

export class Explore extends Component {
  constructor(p) {
    super(p); this.state = { path: parse(), tick: 0 };
    this.onDeep = on => this.props.onDeep && this.props.onDeep(on); this.onOpen = p2 => this.open(p2); this.onFlat = () => this.setState({ flat: true });
    this.onHall = (p2, push) => { setHash(explorePath(p2), push); if (p2 !== this.state.path) this.setState({ path: p2 }); };
  }
  componentDidMount() {
    loadFleet();
    loadSatCounts();
    this.offM = onModel(() => this.setState({ tick: this.state.tick + 1 }));
    this.offK = onBook(() => this.setState({ tick: this.state.tick + 1 }));
    this.offA = onArchive(() => this.setState({ tick: this.state.tick + 1 }));
    this.onPop = () => { if (/^#explore/.test(location.hash)) { const p = parse(); if (p !== this.state.path) { this.setState({ path: p }); this.top(); } } };
    addEventListener('popstate', this.onPop); addEventListener('hashchange', this.onPop);
    // found by the search while the halls are on the screen: walk to where it stands
    this.offR = onRoute(() => { const at = this.stage() && hallPlace(parse()); if (at) { setHash(explorePath(at)); this.setState({ path: at }); } else this.onPop(); });
    // live numbers (Voyager's distance moves a step a minute, "in 2 h 5 min" too): a redraw every 20 s is plenty, none when hidden
    this.iv = setInterval(() => { if (!document.hidden) this.setState({ tick: this.state.tick + 1 }); }, 20000);
  }
  componentWillUnmount() { this.offK && this.offK(); this.offA && this.offA(); this.offM && this.offM(); this.offR && this.offR(); removeEventListener('popstate', this.onPop); removeEventListener('hashchange', this.onPop); clearInterval(this.iv); }
  top() { const sc = this.scroller(); if (sc) sc.scrollTop = 0; }
  scroller() { const el = this.el; if (!el) return null; return el.scrollHeight > el.clientHeight + 2 && getComputedStyle(el).overflowY !== 'visible' ? el : el.closest('.body'); }
  open(path) { setHash(explorePath(path), true); this.setState({ path }); this.top(); }
  // the first page: the Gate and the halls, or the shelves where a device can't draw them
  stage() { const p = this.state.path; return (!p || p === 'wing' || p.startsWith('hall/')) && !this.state.flat && hallsWork(); }
  link(path, label, cls = '') { return path ? html`<a class="xlink ${cls}" href=${explorePath(path)} onClick=${e => { e.preventDefault(); this.open(path); }}>${label}</a>` : label; }

  // ------------------------------------------------------------ pieces
  card(o) {
    const live = this.badge(o);
    return html`<button class="raised xcard" data-lit="1" onClick=${() => this.open(o.path)}>
      ${this.cardMark(o)}
      <span class="xct">${o.kind === 'station' && o.short ? o.short : o.name}</span>
      <span class="xcs">${o.role || o.where || (o.kind === 'company' ? [o.country, o.type].filter(Boolean).join(' · ') : o.group) || ''}</span>
      ${live ? html`<span class="mono xcb ${live.cls || ''}"><span class="seam ${live.cut || ''}" aria-hidden="true"></span>${live.text}</span>` : null}
    </button>`;
  }
  // a company card carries its brand: the mark in the socket, or the wordmark on its own, or a monogram until a logo comes
  cardMark(o) {
    const id = brandOf(o, true);
    if (id && hasMark(id)) return html`<span class="xcg sunk" data-lit="1">${logo(id, 'm', 22)}</span>`;
    if (id && hasLogo(id)) return html`<span class="xcw">${logo(id, 'w', 20)}</span>`;
    if (o.kind === 'company') return html`<span class="xcg sunk xmono mono" data-lit="1" aria-hidden="true">${monogram(o.name)}</span>`;
    return html`<span class="xcg sunk" data-lit="1"><svg width="22" height="22" aria-hidden="true"><use href="#${glyph(o)}"></use></svg></span>`;
  }
  // a link out: the maker's own page, or Wikipedia
  out(label, href, primary) {
    const u = webURL(href); return u ? html`<a class="raised key ${primary ? '' : 'lsec'}" data-lit="1" href=${href} target="_blank" rel="noopener" data-tip=${u.hostname.replace(/^www\./, '')}><svg width="18" height="18" aria-hidden="true" style="margin:-3px 6px -3px -4px;vertical-align:middle"><use href="#ic-ext"></use></svg>${label}</a>` : null;
  }
  // past flights from the archive, each one a replay on the globe
  pastView(list, from, key) {
    const n = (this.state.past && this.state.past[key]) || 8, res = { Success: ['pearl', ''], Failure: ['rose', 'Failed'], 'Partial Failure': ['amb', 'Partial failure'] };
    const landWord = b => { const ld = b && b.landing; if (!ld) return ''; if (ld.short) return ' · ' + ld.short; if (!ld.attempt) return ' · expended'; return ' · ' + (ld.success === false ? 'lost at ' : ld.success ? 'landed ' : 'landing ') + (ld.whereAbbr || ''); };
    return html`<div class="xpast">${list.slice(0, n).map(l => { const r = res[l.status] || ['', ''], b = (l.boosters || [])[0]; return html`<button class="raised row lrow xpf" data-lit="1" onClick=${() => go({ tab: 'orbit', osel: 'L:' + l.id }, from)} aria-label=${'Replay ' + (l.mission || l.rocket) + ' on the globe'}>
      <span class="seam ${r[0]} lcut" aria-hidden="true"></span>
      <span class="lmid"><span class="lt">${l.mission || shortRocket(l.rocket)}</span><span class="ls">${fmtD(Date.parse(l.net))} · ${shortRocket(l.rocket)}${b && b.serial ? ' · ' + b.serial : ''}${landWord(b)}${r[1] ? ' · ' + r[1] : ''}</span></span>
      <span class="xpr" aria-hidden="true"><svg width="18" height="18"><use href="#ic-replay"></use></svg></span>
    </button>`; })}
    ${list.length > n ? html`<button class="xgo xmorep" onClick=${() => this.setState({ past: { ...(this.state.past || {}), [key]: n + 24 } })}>Show ${Math.min(24, list.length - n)} more ›</button>` : null}</div>`;
  }
  pastBlock(list, from, key, title = 'Past flights') {
    if (!list || !list.length) return null;
    const ix = archiveIndex(), partial = ix && !ix.done && ix.cursor ? ' · archive back to ' + new Date(ix.cursor).getFullYear() + ' so far' : '';
    return this.block(title, html`<p class="lp xnote2">Pick one to replay it on the globe with the drum.</p>${this.pastView(list, from, key)}`, html`<span class="mono">${fmtN(list.length)} ${list.length === 1 ? 'flight' : 'flights'}${partial}</span>`);
  }
  badge(o) {
    if (o.kind === 'station') {
      if (o.status === 'crewed') { const c = crewOf(o); return { text: (c && c.crew != null ? c.crew : '—') + ' aboard', cut: 'lit' }; }
      return { text: o.status === 'retired' ? (o.from + '–' + o.to) : (o.net || 'Planned'), cut: o.status === 'retired' ? '' : 'pearl' };
    }
    if (o.group2) { const n = satCount(o.group2); return n ? { text: fmtN(n) + ' up', cut: 'lit' } : null; }
    if (o.deep) { const d = deep(o.deep); return { text: lightWords(d.light) + ' away', cut: 'pearl' }; }
    if (o.kind === 'mission' && o.year) return { text: 'Since ' + o.year, cut: 'pearl' };
    const { up } = launchesOf(o), l = up[0];
    if (l) { const t = Date.parse(l.net), rem = (t - Date.now()) / 1000; return { text: l.status === 'In Flight' ? 'In flight' : rem > 0 ? 'Next in ' + span(rem) : statusOf(l, Date.now()).pending ? 'Latest: result pending' : 'Next: ' + whenOf(l, Date.now()).big, cut: l.status === 'In Flight' ? 'lit' : 'pearl' }; }
    if (o.status === 'coming') return { text: 'In development', cut: '' };
    return null;
  }
  row(l, from) {
    const now = Date.now(), s = statusOf(l, now), wh = whenOf(l, now);
    return html`<button class="raised row lrow" data-lit="1" onClick=${() => go({ tab: 'launches', launch: l.id }, from)}>
      <span class="seam ${s.cut} lcut" aria-hidden="true"></span>
      <span class="lmid"><span class="lt">${titleOf(l)}</span><span class="ls">${subOf(l)}</span></span>
      <span class="lrt"><span class="ltm">${DONE.has(l.status) ? new Date(l.net).toLocaleDateString([], { day: 'numeric', month: 'short' }) : wh.vague ? wh.big : wh.day ? html`<abbr title="No earlier than: the day is set, the time isn’t">NET</abbr>` : (new Date(l.net).toDateString() === new Date(now).toDateString() ? '' : new Date(l.net).toLocaleDateString('en', { weekday: 'short' }) + ' ') + wh.big}</span><span class="mono lst ${s.cut === 'amb' ? 'lamb' : s.cut === 'rose' ? 'lrose' : s.live ? 'llive' : ''}">${DONE.has(l.status) ? s.word : wh.rel && wh.rel.startsWith('in ') ? wh.rel : s.word}</span></span>
    </button>`;
  }
  facts(rows) {
    const r = (rows || []).filter(x => x && x[1] != null && x[1] !== '');
    return r.length ? html`<div class="sunk xfacts" data-lit="1">${r.map(([k, v, u]) => html`<div><div class="mono">${k}</div><div class="xfv">${v}${u ? html`<span>${u}</span>` : null}</div></div>`)}</div>` : null;
  }
  block(title, body, extra) { return body ? html`<div class="lblock"><div class="mono lbh xbh"><span>${title}</span>${extra || null}</div>${body}</div>` : null; }
  related(chips) {
    const c = chips.filter(x => x && x.path);
    return c.length ? html`<div class="xrel">${c.map(x => html`<button class="raised lchip" data-lit="1" onClick=${() => this.open(x.path)}><svg width="16" height="16" aria-hidden="true"><use href="#${x.icon || 'ic-globe'}"></use></svg>${x.name}</button>`)}</div>` : null;
  }
  keys(list) { const k = list.filter(Boolean); return k.length ? html`<div class="lacts">${k}</div>` : null; }
  key(label, icon, fn, primary) {
    const b = html`<button class="raised key ${primary ? '' : 'lsec'}" data-lit="1" onClick=${fn}><svg width="18" height="18" aria-hidden="true" style=${primary ? 'margin:-3px 6px -3px -4px;vertical-align:middle' : ''}><use href="#${icon}"></use></svg>${label}</button>`;
    return primary ? html`<span class="pfloor">${b}</span>` : b;
  }
  share(o) {
    const url = location.href.split('#')[0] + explorePath(o.path), t = o.name + ' · Apogee';
    if (navigator.share) navigator.share({ title: t, url }).catch(() => {}); else { try { navigator.clipboard.writeText(url); this.props.say && this.props.say('Link copied'); } catch (e) { /* fine */ } }
  }
  shareKey(o) { return html`<button class="lens" data-lit="1" aria-label=${'Share ' + o.name} data-tip="Share" onClick=${() => this.share(o)}><span class="pr spec"></span><span class="gl"><svg class="hi" width="20" height="20" aria-hidden="true"><use href="#ic-share"></use></svg><svg class="ink" width="20" height="20" aria-hidden="true"><use href="#ic-share"></use></svg></span></button>`; }

  // ------------------------------------------------------------ shelf features
  timeline(compact) {
    const S = stationSpans(), y0 = 1970, y1 = 2036, nowY = new Date().getFullYear() + new Date().getMonth() / 12, x = y => ((y - y0) / (y1 - y0) * 100).toFixed(2) + '%';
    const rows = compact ? S.filter(s => s.status !== 'retired' || ['mir', 'skylab'].includes(s.id)) : S;
    return html`<div class="xtl" role="img" aria-label="Every station on one timeline, 1970 to 2035">
      <div class="xtl-ax mono">${[1970, 1980, 1990, 2000, 2010, 2020, 2030].map(y => html`<span style=${'left:' + x(y)}>${y}</span>`)}</div>
      ${rows.map(s => { const to = s.to || (s.status === 'crewed' ? nowY : s.from + 1.2); return html`<button class="xtl-r" onClick=${() => this.open('station/' + s.id)}>
        <span class="xtl-n">${s.name}</span>
        <span class="xtl-t"><span class="xtl-b ${s.status}" style=${'left:' + x(s.from) + ';width:calc(' + x(Math.min(y1, to)) + ' - ' + x(s.from) + ')'}></span>${s.status === 'crewed' && s.to ? html`<span class="xtl-b plan" style=${'left:' + x(nowY) + ';width:calc(' + x(s.to) + ' - ' + x(nowY) + ')'}></span>` : null}</span>
      </button>`; })}
      <span class="xtl-now" style=${'left:calc(var(--xtl-n) + (100% - var(--xtl-n)) * ' + ((nowY - y0) / (y1 - y0)).toFixed(4) + ')'} aria-hidden="true"></span>
    </div>`;
  }
  ladderView() {
    const rows = ladder(), lo = Math.log10(1e-3), hi = Math.log10(2e5);
    return html`<div class="xlad">${rows.map(r => html`<button class="xlad-r" onClick=${() => this.open(r.path)}>
      <span class="xlad-n">${r.name}</span>
      <span class="xlad-t"><span class="seam xlad-b pearl" style=${'width:' + Math.max(2, (Math.log10(Math.max(r.s, 1e-3)) - lo) / (hi - lo) * 100).toFixed(1) + '%'}></span></span>
      <span class="xlad-v mono">${r.approx ? '≈ ' : ''}${lightWords(r.s)}</span>
    </button>`)}<div class="mono xfoot">One-way light time from Earth, now · log scale${rows.some(r => r.approx) ? ' · ≈ approximate' : ''}</div></div>`;
  }
  lifeView() {
    const rows = lifeRows(), max = 50;
    return html`<div class="xlife">${rows.map(r => html`<button class="xlad-r" onClick=${() => this.open('mission/' + r.id)}>
      <span class="xlad-n">${r.name}</span>
      <span class="xlad-t"><span class="seam xlad-b" style=${'width:' + Math.min(100, r.act / max * 100).toFixed(1) + '%'}></span><span class="seam pearl xlad-p" style=${'width:' + (r.plan / max * 100).toFixed(1) + '%'}></span></span>
      <span class="xlad-v mono">${Math.floor(r.act)} / ${r.plan} y</span>
    </button>`)}<div class="mono xfoot"><span class="xkey pearl"></span>Planned <span class="xkey"></span>Actual · years</div></div>`;
  }
  fleetView(list, n = 8, from) {
    const now = Date.now();
    return list.length ? html`<div class="xfleet">${list.slice(0, n).map(b => { const nl = b.nextLaunch && launchById(b.nextLaunch); return html`<button class="sunk lboost xbst" data-lit="1" onClick=${() => this.open(P.booster(b.serial))}>
      <span class="lbs">${b.serial}</span><span class="lmid"><span class="lt">${b.flights ? b.flights + (b.flights === 1 ? ' flight' : ' flights') : 'New'}${b.landings ? ' · ' + b.landings + (b.landings === 1 ? ' landing' : ' landings') : ''}</span><span class="ls">${nl ? 'Next: ' + titleOf(nl) + (Date.parse(nl.net) > now ? ' · in ' + span((Date.parse(nl.net) - now) / 1000) : '') : b.status || (b.last ? 'Last flew ' + fmtD(Date.parse(b.last)) : shortRocket(b.config || ''))}</span></span>
    </button>`; })}</div>` : null;
  }

  // ------------------------------------------------------------ your wing, where a device can't draw the halls: the same things, as a shelf
  night(n) {
    const t = Date.parse(n.net), name = (n.mission && !/unknown|undisclosed|tbd/i.test(n.mission) && n.mission) || shortRocket(n.rocket) || n.name, flip = () => { const r = wasThere(n.id, !n.there); uiSound(r === 'ok' ? (n.there ? 'off' : 'confirm') : 'error'); if (r !== 'ok') this.setState({ bad: n.id, badW: wordFor(r) }); };
    return html`<div class="xnight"><${Plate} n=${n} dark=${!!this.props.dark} size=${132} /><span class="xct">${name}</span><span class="xcs">${shortRocket(n.rocket)}${n.rocket ? ' · ' : ''}${fmtD(t)}${n.status === 'Failure' ? ' · lost' : ''}</span>
      <span class="xnk"><button class="key lsec ${n.there ? 'sunk' : 'raised'}" data-lit="1" data-snd="none" aria-pressed=${n.there ? 'true' : 'false'} onClick=${flip}>${this.state.bad === n.id ? this.state.badW : 'I was there'}</button><button class="xgo" onClick=${() => dropNight(n.id)}>Take it down</button></span></div>`;
  }
  wing(all) {
    const b = readBook(), l = nights(b), kept = Object.entries(b.fav).sort((p, q) => q[1].at - p[1].at).map(([p]) => get(...p.split('/'))).filter(Boolean), few = all ? l : l.slice(0, 6), many = l.length + kept.length;
    const body = many ? html`${few.length ? html`<div class="mono lday">Nights</div><div class="xnights">${few.map(n => this.night(n))}</div>` : null}${(all ? [['vehicle', 'Rockets'], ['station', 'Stations'], ['mission', 'Missions'], ['company', 'Makers']] : [['', 'Kept']]).map(([k, name]) => { const g = kept.filter(o => !k || o.kind === k); return g.length ? html`<div class="mono lday">${name}</div><div class="xgrid">${(all ? g : g.slice(0, 6)).map(o => this.card(o))}</div>` : null; })}`
      : html`<p class="lp">Nothing stands here yet. Keep a rocket, a station, a mission or a maker, and you find it here.</p>`;
    if (all) return html`<div class="xhub"><button class="lback" onClick=${() => this.open('')}><svg width="18" height="18" aria-hidden="true" style="transform:rotate(90deg)"><use href="#ic-chev"></use></svg>Explore</button><div class="mono" style="display:flex;align-items:center;gap:8px"><svg width="16" height="16" aria-hidden="true"><use href="#ic-keep"></use></svg>Explore</div><h1 class="lh1">Your wing</h1><div class="lsite">What you keep, and the nights you were there</div>${body}</div>`;
    return html`<section class="xshelf" aria-label="Your wing"><div class="xsh"><span class="sunk xshg" data-lit="1"><svg width="20" height="20" aria-hidden="true"><use href="#ic-keep"></use></svg></span><span class="lmid"><span class="xsht">Your wing</span><span class="ls">What you keep, and the nights you were there</span></span>${many ? html`<button class="xgo" onClick=${() => this.open('wing')}>All ${many} ›</button>` : null}</div>${body}</section>`;
  }

  // ------------------------------------------------------------ hub and shelves
  hub() {
    const m = model(), rec = records();
    const shelf = (id, items, extra) => {
      const S = SHELVES.find(s => s.id === id);
      return html`<section class="xshelf" aria-label=${S.title}>
        <div class="xsh"><span class="sunk xshg" data-lit="1"><svg width="20" height="20" aria-hidden="true"><use href="#${S.icon}"></use></svg></span><span class="lmid"><span class="xsht">${S.title}</span><span class="ls">${S.sub}</span></span><button class="xgo" onClick=${() => this.open(id)}>All ${items.length} ›</button></div>
        ${extra || null}
        <div class="xgrid">${items.slice(0, 6).map(o => this.card(o))}</div>
      </section>`;
    };
    const V = m.list.filter(o => o.kind === 'vehicle' && !o.gen && o.status !== 'retired'), Sx = m.list.filter(o => o.kind === 'station'), Mx = m.list.filter(o => o.kind === 'mission'), Cx = m.list.filter(o => o.kind === 'company' && !o.gen);
    return html`<div class="xhub">
      <div class="mono">Explore</div>
      <h1 class="lh1">Everything behind the launches</h1>
      <button class="sunk osearch xsearch" data-lit="1" data-pal="1" onClick=${() => openSearch('explore')}><svg width="20" height="20" aria-hidden="true"><use href="#ic-search"></use></svg><span>Rockets, boosters, stations, missions, pads</span></button>
      ${this.wing(false)}
      ${shelf('vehicles', V, rec.most ? html`<div class="sunk xrec" data-lit="1">
        <div><div class="mono">Most-flown booster</div><div class="xfv">${this.link(P.booster(rec.most.serial), rec.most.serial)}<span>${rec.most.flights} flights</span></div></div>
        ${rec.fast ? html`<div><div class="mono">Fastest turnaround</div><div class="xfv">${span(rec.fast.fastest)}<span>${rec.fast.serial}</span></div></div>` : null}
        ${rec.f9landings ? html`<div><div class="mono">Falcon landings</div><div class="xfv">${fmtN(rec.f9landings)}</div></div>` : null}
      </div>` : null)}
      ${shelf('stations', [...Sx.filter(s => s.status === 'crewed'), ...Sx.filter(s => s.status === 'coming'), ...Sx.filter(s => s.status === 'retired')], html`<div class="sunk xpanel" data-lit="1"><div class="mono xbh"><span>Every station, one timeline</span></div>${this.timeline(true)}</div>`)}
      ${shelf('missions', Mx, html`<div class="sunk xpanel" data-lit="1"><div class="mono xbh"><span>How far the fleet is, in signal delay</span></div>${this.ladderView()}</div>`)}
      ${shelf('companies', Cx)}
    </div>`;
  }
  shelfPage(id) {
    const S = SHELVES.find(s => s.id === id), m = model();
    const groups = (list, order) => { const g = new Map(); for (const o of list) { const k = o.group || 'Other'; if (!g.has(k)) g.set(k, []); g.get(k).push(o); } return [...g.entries()].sort((a, b) => (order.indexOf(a[0]) + 99) % 99 - (order.indexOf(b[0]) + 99) % 99); };
    let body;
    if (id === 'vehicles') {
      const cur = m.list.filter(o => o.kind === 'vehicle' && !o.parent), rec = records();
      body = html`${rec.leaders.length ? this.block('Fleet leaders', this.fleetView(rec.leaders, 6, S.title)) : null}
        ${groups(cur.filter(o => !o.gen), ['Flying', 'Coming', 'Retired']).map(([g, list]) => html`<div class="mono lday">${g}</div><div class="xgrid">${list.map(o => this.card(o))}</div>`)}
        ${cur.some(o => o.gen) ? html`<div class="mono lday">Also on the schedule</div><div class="xgrid">${cur.filter(o => o.gen).map(o => this.card(o))}</div>` : null}`;
    } else if (id === 'stations') {
      const list = m.list.filter(o => o.kind === 'station');
      body = html`<div class="sunk xpanel" data-lit="1"><div class="mono xbh"><span>Every station, one timeline</span></div>${this.timeline(false)}</div>
        ${groups(list, ['Crewed now', 'On the way', 'Retired']).map(([g, l]) => html`<div class="mono lday">${g}</div><div class="xgrid">${l.map(o => this.card(o))}</div>`)}`;
    } else if (id === 'missions') {
      const list = m.list.filter(o => o.kind === 'mission');
      body = html`<div class="sunk xpanel" data-lit="1"><div class="mono xbh"><span>How far the fleet is, in signal delay</span></div>${this.ladderView()}</div>
        ${groups(list, ['Artemis', 'The Moon', 'Constellations', 'Deep space', 'Mars', 'Observatories', 'Earth & Sun']).map(([g, l]) => html`<div class="mono lday">${g}</div><div class="xgrid">${l.map(o => this.card(o))}</div>`)}
        <div class="sunk xpanel" data-lit="1"><div class="mono xbh"><span>Design life against actual life</span></div>${this.lifeView()}<p class="lp xnote2">The part NASA rarely advertises and arguably does best: Voyager’s prime mission was four years.</p></div>`;
    } else {
      const list = m.list.filter(o => o.kind === 'company');
      body = html`${[['Agencies', list.filter(o => !o.gen && o.type === 'Government')], ['Companies', list.filter(o => !o.gen && o.type !== 'Government')], ['Also on the schedule', list.filter(o => o.gen)]].filter(x => x[1].length).map(([g, l]) => html`<div class="mono lday">${g}</div><div class="xgrid">${l.map(o => this.card(o))}</div>`)}`;
    }
    return html`<div class="xhub">
      <button class="lback" onClick=${() => this.open('')}><svg width="18" height="18" aria-hidden="true" style="transform:rotate(90deg)"><use href="#ic-chev"></use></svg>Explore</button>
      <div class="mono" style="display:flex;align-items:center;gap:8px"><svg width="16" height="16" aria-hidden="true"><use href="#${S.icon}"></use></svg>Explore</div>
      <h1 class="lh1">${S.title}</h1><div class="lsite">${S.sub}</div>
      ${body}
    </div>`;
  }

  // ------------------------------------------------------------ the object page
  page(o) {
    const now = Date.now(), shelf = SHELVES.find(s => s.id === ({ vehicle: 'vehicles', booster: 'vehicles', pad: 'vehicles', station: 'stations', mission: 'missions', company: 'companies' })[o.kind]);
    const { up, recent } = launchesOf(o), next = up[0] || null, co = o.co ? get('company', o.co) : null, name = o.kind === 'station' && o.short ? o.short : o.name;
    const from = name;
    let status = null, keys = [], facts = o.facts || [], blocks = [], related = [], eyebrow = KIND_WORD[o.kind], sub = '';
    const nextLine = next ? (next.status === 'In Flight' ? 'In flight: ' + titleOf(next) : 'Next: ' + titleOf(next) + (Date.parse(next.net) > now ? ' · in ' + span((Date.parse(next.net) - now) / 1000) : '')) : '';
    if (co) { eyebrow = co.name + ' · ' + eyebrow; related.push({ path: co.path, name: co.name, icon: 'ic-company' }); } else if (o.coName) eyebrow = o.coName + ' · ' + eyebrow;
    if (next) keys.push(this.key(next.status === 'In Flight' ? 'In flight now' : 'Next launch', 'ic-calendar', () => go({ tab: 'launches', launch: next.id }, from), true));

    if (o.kind === 'vehicle') {
      const s = statsOf(o), fam = o.parent ? get('vehicle', o.parent) : null;
      sub = [o.role, fam ? fam.name + ' family' : ''].filter(Boolean).join(' · ');
      status = { cut: o.status === 'coming' ? '' : 'pearl', word: o.status === 'coming' ? 'In development' : o.status === 'retiring' ? 'Last missions' : 'Flying', detail: nextLine };
      if (fam) related.push({ path: fam.path, name: fam.name + ' family', icon: 'ic-rocket' });
      if (!o.facts && s) facts = [['Height', s.height, 'm'], ['To low orbit', s.leo ? fmtN(s.leo) : null, 'kg'], ['First flight', s.maiden ? s.maiden.slice(0, 4) : null, ''], ['Reusable', o.reusable ? 'Yes' : null, '']];
      if (s && s.launches) blocks.push(this.block('Record', html`<div class="sunk xfacts" data-lit="1"><div><div class="mono">Launches</div><div class="xfv">${fmtN(s.launches)}</div></div><div><div class="mono">Successful</div><div class="xfv">${fmtN(s.ok)}<span>${s.launches ? Math.round(s.ok / s.launches * 100) + '%' : ''}</span></div></div><div><div class="mono">In a row</div><div class="xfv">${fmtN(s.streak)}</div></div>${s.landings ? html`<div><div class="mono">Landings</div><div class="xfv">${fmtN(s.landings)}</div></div>` : html`<div><div class="mono">Since</div><div class="xfv">${s.maiden ? s.maiden.slice(0, 4) : '—'}</div></div>`}</div>`));
      if (o.id === 'starship') {
        const F = starshipFlights();
        blocks.push(this.block('Programme', html`<div class="sunk xfacts" data-lit="1"><div><div class="mono">Flown</div><div class="xfv">${F.n}<span>${F.integrated} integrated</span></div></div><div><div class="mono">Successes</div><div class="xfv">${F.ok}</div></div><div><div class="mono">Partial · failed</div><div class="xfv">${F.part} · ${F.fail}</div></div><div><div class="mono">Clean streak</div><div class="xfv">${F.streak}</div></div></div>
          <div class="xss" role="list" aria-label="Every Starship flight, in order">${F.flights.map(f => html`<span role="listitem" class="xssf ${f.r}" title=${f.n + ' · ' + fmtD(f.t) + ' · ' + (f.r === 'ok' ? 'success' : f.r === 'part' ? 'partial' : 'failure') + (f.note ? ' · ' + f.note : '')}><i>${f.r === 'ok' ? '✓' : f.r === 'part' ? '~' : '✗'}</i>${f.n.replace('Flight ', 'F').replace('IFT-', 'IFT')}</span>`)}</div>
          <p class="lp xnote2">Three losses in a row across Flights 7–9 in 2025, then a clean run: the first orbit on Flight 14, the first ship caught on Flight 15, and both halves caught on Flight 16.</p>`));
      }
      if (o.family) { const vs = variantsOf(o); if (vs.length) blocks.push(this.block('Versions', html`<div class="xgrid">${vs.map(v => this.card(v))}</div>`)); }
      const fl = fleetOf(o); if (fl.length) blocks.push(this.block('Fleet', this.fleetView(fl, 12, from), fl.length > 12 ? html`<span class="mono">${fl.length} boosters</span>` : null));
      const all = companyFlights(o.co); if (all) blocks.push(this.pastBlock(flightsOf(all, o.id, o.family), from, o.path));
      for (const st of model().list.filter(x => x.kind === 'station' && x.partners && x.partners.includes('Falcon 9') && o.id === 'falcon-9')) related.push({ path: st.path, name: st.name, icon: 'ic-station' });
    } else if (o.kind === 'booster') {
      const v = o.vid ? get('vehicle', o.vid) : null, b = o.booster || o;
      eyebrow = (v ? v.name + ' · ' : '') + 'Booster'; sub = v ? (v.role || '') : shortRocket(b.config || '');
      status = { cut: next ? 'pearl' : '', word: b.status || (next ? 'Active' : 'Fleet'), detail: nextLine };
      facts = [['Flights', b.flights != null ? fmtN(b.flights) : null, ''], ['Landings', b.landings != null ? fmtN(b.landings) : null, b.landAttempts ? 'of ' + b.landAttempts : ''], ['First flight', b.first ? fmtD(Date.parse(b.first)) : null, ''], ['Fastest turnaround', b.fastest ? span(b.fastest) : null, '']];
      if (v) related.push({ path: v.path, name: v.name, icon: 'ic-rocket' });
      if (b.details) blocks.push(this.block('Notes', html`<p class="lp">${b.details}</p>`));
      const all = companyFlights(v && v.co); if (all) blocks.push(this.pastBlock(all.filter(l => (l.boosters || []).some(x => x.serial === b.serial)), from, o.path, 'This booster’s flights'));
    } else if (o.kind === 'station') {
      const c = crewOf(o);
      sub = o.partners || '';
      status = o.status === 'crewed' ? { cut: 'lit', word: 'Crewed now', detail: c ? (c.crew != null ? c.crew + ' aboard' : '') + (c.expeditions.length ? ' · ' + c.expeditions.join(', ') : '') : 'In orbit' } : o.status === 'coming' ? { cut: 'pearl', word: 'On the way', detail: o.net || '' } : { cut: '', word: 'Retired', detail: o.from + '–' + o.to };
      if (o.osel) keys.push(this.key('Show on the globe', 'ic-globe', () => go({ tab: 'orbit', osel: o.osel }, from), !next));
      if (c && (c.people || []).length) blocks.push(this.block('Aboard', html`<div class="lkv">${c.people.map(p => html`<div><span class="mono">${p.agency || ''}</span><span>${p.name}${p.role ? html` <span class="xmut">· ${p.role}</span>` : null}</span></div>`)}</div>`));
      if (c && c.docked.length) blocks.push(this.block('Docked now', html`<div class="lkv">${c.docked.map(d => html`<div><span class="mono">${d.port}</span><span>${d.craft.name}</span></div>`)}</div>`));
      for (const sec of o.sections || []) blocks.push(this.block(sec.title, html`<div class="lkv">${sec.rows.map(r => html`<div><span class="mono">${r[2] || ''}</span><span>${r[0]}<span class="xmut"> · ${r[1]}</span></span></div>`)}</div>`));
      if (o.status !== 'crewed') blocks.push(this.block('Where it sits', html`${this.timeline(false)}`));
    } else if (o.kind === 'mission') {
      sub = [o.where, o.year ? 'since ' + o.year : ''].filter(Boolean).join(' · ');
      status = { cut: o.group2 ? 'lit' : 'pearl', word: o.group2 ? 'In orbit' : 'Active', detail: nextLine || o.where };
      if (o.osel) keys.push(this.key('Show on the globe', 'ic-globe', () => go({ tab: 'orbit', osel: o.osel }, from), !next));
      if (o.group2) { needCatalog(); const n = satCount(o.group2); if (n != null) facts = [['Working now', fmtN(n), 'tracked by CelesTrak'], ...facts.slice(0, 3)];
        const sh = shellsOf(o.group2); if (sh.length) blocks.push(this.block('Shells', html`<div class="lkv">${sh.map(x => html`<div><span class="mono">${fmtN(x.n)}</span><span>${x.label}<span class="xmut"> · ${x.sub}</span></span></div>`)}</div>`)); }
      if (o.deep) { const d = deep(o.deep), ld = 25.902e9;
        facts = [['From Earth', (d.exact ? '' : '≈ ') + (d.km / 1e9).toFixed(3), 'billion km'], ['Light time', lightWords(d.light), 'one way'], ...facts.slice(0, 2)];
        if (o.deep === 'v1') blocks.push(this.block('One light-day', html`<p class="lp">${d.km >= ld ? html`Voyager 1 passed <b>25,902,000,000 km</b>, the distance light covers in a day, on 18 November 2026. It has gone <b>${fmtN(Math.round((d.km - ld) / 1e6))} million km</b> further since.` : html`Voyager 1 reaches one light-day out on 18 November 2026.`} A command sent now arrives in <b>${lightWords(d.light)}</b>; the answer takes as long again.</p>
          <div class="lkv"><div><span class="mono">Heard by</span><span>Deep Space Network: Goldstone, Madrid and Canberra, about 120° apart so one always sees it</span></div><div><span class="mono">Signal</span><span>≈ 10⁻¹⁹ W reaching a 70-metre dish</span></div></div>`)); }
      for (const sec of o.sections || []) blocks.push(this.block(sec.title, html`<div class="lkv">${sec.rows.map(r => html`<div><span class="mono">${r[2] || ''}</span><span>${r[0]}<span class="xmut"> · ${r[1]}</span></span></div>`)}</div>${sec.note ? html`<div class="mono xfoot">${sec.note}</div>` : null}`));
      if (o.plan) { const r = lifeRows().find(x => x.id === o.id); if (r) blocks.push(this.block('Design life against actual life', html`<div class="xlife"><div class="xlad-r"><span class="xlad-n">${r.name}</span><span class="xlad-t"><span class="seam xlad-b" style=${'width:' + Math.min(100, r.act / 50 * 100).toFixed(1) + '%'}></span><span class="seam pearl xlad-p" style=${'width:' + (r.plan / 50 * 100).toFixed(1) + '%'}></span></span><span class="xlad-v mono">${Math.floor(r.act)} / ${r.plan} y</span></div></div>`)); }
      const sib = model().list.filter(x => x.kind === 'mission' && x.group === o.group && x.id !== o.id).slice(0, 6); sib.forEach(x => related.push({ path: x.path, name: x.name, icon: 'ic-mission' }));
    } else if (o.kind === 'company') {
      sub = [o.country, o.type, o.founded ? 'since ' + o.founded : ''].filter(Boolean).join(' · ');
      status = { cut: next ? 'pearl' : '', word: next ? (next.status === 'In Flight' ? 'Flying now' : 'Launching') : o.type || 'Company', detail: nextLine || (o.base || '') };
      facts = o.founded ? [['Founded', o.founded, ''], ['Based in', o.base, ''], ['Country', o.country, ''], ['Kind', o.type, '']] : [['Country', o.country, ''], ['Kind', o.type, ''], ['Coming up', up.length ? up.length : null, 'launches'], ['Recent', recent.length || null, 'results']];
      const m = model().list, mine = k => m.filter(x => x.kind === k && x.co === o.id);
      const vs = mine('vehicle').filter(v => !v.parent); if (vs.length) blocks.push(this.block('What they fly', html`<div class="xgrid">${vs.map(v => this.card(v))}</div>`));
      const ss = mine('station'); if (ss.length) blocks.push(this.block('Stations', html`<div class="xgrid">${ss.map(v => this.card(v))}</div>`));
      const all = companyFlights(o.id); if (all) blocks.push(this.pastBlock(all, from, o.path));
      const ms = mine('mission'); if (ms.length) blocks.push(this.block('Missions & science', html`<div class="xgrid">${ms.slice(0, 12).map(v => this.card(v))}</div>`, ms.length > 12 ? html`<button class="xgo" onClick=${() => this.open('missions')}>All ${ms.length} ›</button>` : null));
      related = related.filter(r => r.path !== o.path);
    } else if (o.kind === 'pad') {
      const L = [...up, ...recent], last = L.find(l => l.counts) || null, home = getHome();
      eyebrow = 'Launch pad'; sub = o.site || '';
      status = { cut: next ? 'pearl' : '', word: next ? 'Active' : 'Pad', detail: nextLine };
      facts = [['This year', last && last.counts && last.counts.padYear ? fmtN(last.counts.padYear) : null, 'launches'], ['All time', last && last.counts && last.counts.pad ? fmtN(last.counts.pad) : null, 'launches'], ['Position', o.lat != null ? Math.abs(o.lat).toFixed(2) + '°' + (o.lat >= 0 ? 'N' : 'S') + ' ' + Math.abs(o.lon).toFixed(2) + '°' + (o.lon >= 0 ? 'E' : 'W') : null, ''], ['From home', home && o.lat != null ? fmtN(Math.round(distKm(home, o))) : null, 'km']];
      const who = new Map(); for (const l of L) { const v = P.vehicle(l); if (v && !who.has(v)) who.set(v, get(...v.split('/'))); }
      [...who.values()].filter(Boolean).forEach(v => related.push({ path: v.path, name: v.name, icon: 'ic-rocket' }));
    }
    if (o.kind !== 'company' && o.kind !== 'pad') { const vs = o.kind === 'mission' && o.id === 'artemis' ? [get('vehicle', 'sls')] : []; vs.filter(Boolean).forEach(v => related.push({ path: v.path, name: v.name, icon: 'ic-rocket' })); }
    const upB = up.length ? this.block('Coming up', html`${up.slice(0, 6).map(l => this.row(l, from))}`, up.length > 6 ? html`<span class="mono">${up.length} in all</span>` : null) : null;
    const reB = recent.length ? this.block('Recent', html`${recent.slice(0, 5).map(l => this.row(l, from))}`) : null;
    const relB = related.length ? this.block('Related', this.related(related)) : null;
    const brand = o.kind === 'company' ? o.brand : co && co.brand, own = brandOf(o, true), coLogo = co && hasLogo(co.id) ? co.id : null;
    // links out: the maker's own page (a rocket without one points at its maker's), and Wikipedia
    const site = o.url || (o.kind === 'vehicle' && co && co.url) || null;
    keys.push(html`<${KeepKey} key=${o.path} path=${o.path} name=${name} />`);
    keys.push(this.out(o.kind === 'vehicle' && !o.url && site ? co.name : 'Website', site, false), this.out('Wikipedia', o.wiki, false));
    if (coLogo && !own) eyebrow = eyebrow.replace(co.name + ' · ', '');
    // a wordmark that spells the name is the title: no second heading saying the same (the heading stays for screen readers)
    const wordTitle = !!(own && LOGO[own] && LOGO[own].w);
    return html`<div class="xpage ${brand ? 'branded' : ''}" style=${brand ? '--brand:' + brand : ''}>
      <section class="xpmain" aria-label=${name}>
        <button class="lback" onClick=${() => this.open(shelf ? shelf.id : '')}><svg width="18" height="18" aria-hidden="true" style="transform:rotate(90deg)"><use href="#ic-chev"></use></svg>${shelf ? shelf.title : 'Explore'}</button>
        ${own && hasLogo(own) ? html`<div class="xlplate">${logo(own, 'w', wordTitle ? 34 : 30, o.name)}</div>` : null}
        <div class="mono xeye"><span class="xbrand" aria-hidden="true"></span>${coLogo && !own ? html`<button class="xeyl" onClick=${() => this.open(co.path)} aria-label=${co.name} data-tip=${co.name}>${logo(co.id, 'w', 11)}</button><span aria-hidden="true">·</span>` : html`<svg width="16" height="16" aria-hidden="true"><use href="#${glyph(o)}"></use></svg>`}${eyebrow}</div>
        <h1 class=${wordTitle ? 'vh' : 'lh1'}>${o.name}</h1>
        ${sub ? html`<div class="lsite">${sub}</div>` : null}
        ${status ? html`<div class="lstat"><span class="seam ${status.cut}" style="width:4px;height:16px;flex:0 0 auto"></span><span class="mono" style="color:var(--ink);font-weight:500">${status.word}</span>${status.detail ? html`<span class="lstd">${status.detail}</span>` : null}</div>` : null}
        ${this.keys([...keys, this.shareKey(o)])}
        ${this.facts(facts)}
        ${o.about ? html`<p class="lp xabout">${o.about}</p>` : null}
        ${blocks}
        <div class="xnarrow">${upB}${reB}${relB}</div>
        ${o.gen ? html`<div class="mono lsrc">Made from Launch Library 2 data</div>` : null}
      </section>
      <aside class="xpside" aria-label="Coming up and related">${upB || html`<div class="lblock"><div class="mono lbh">Coming up</div><div class="lemd" style="margin:8px 2px">Nothing on the schedule.</div></div>`}${reB}${relB}</aside>
    </div>`;
  }

  render() {
    const path = this.state.path || '', parts = path.split('/');
    if (this.stage()) return html`<${Halls} path=${path === 'wing' ? 'hall/wing' : path} dark=${!!this.props.dark} onDeep=${this.onDeep} onRoute=${this.onHall} onOpen=${this.onOpen} onFail=${this.onFlat} />`;
    let body;
    if (path === 'wing' || path.startsWith('hall/wing')) body = this.wing(true);
    else if (!path || path.startsWith('hall')) body = this.hub();
    else if (parts.length === 1 && SHELVES.some(s => s.id === parts[0])) body = this.shelfPage(parts[0]);
    else { const o = get(parts[0], parts.slice(1).join('/')); body = o ? this.page(o) : html`<div class="xhub"><button class="lback" onClick=${() => this.open('')}><svg width="18" height="18" aria-hidden="true" style="transform:rotate(90deg)"><use href="#ic-chev"></use></svg>Explore</button><div class="lempty"><span class="sunk lsock"><svg width="22" height="22" aria-hidden="true"><use href="#ic-search"></use></svg></span><div class="lemt">Nothing here yet</div><div class="lemd">This page needs data that hasn’t loaded, or the link is old. Search finds it if it exists.</div><button class="raised key" data-lit="1" onClick=${() => openSearch('explore')}>Search Explore</button></div></div>`; }
    return html`<div class="xwrap" ref=${n => (this.el = n)}>${body}</div>`;
  }
}
