// Everything the template draws, worked out once per render; and the small time and number helpers it uses.
// Mixed into Logic (logic.js): `this` is the app.
import { catalog, GROUP_LABEL, find } from '../sky/catalog';
import { launchDayOn, inPlan } from '../launch/LaunchDay.js';
// @ts-ignore
import { eventTitle } from '../launch/ics.mjs';
import { anyLaunch } from '../launch/archive.js';
import { liveEvents, nextOf, allLaunches, recentLaunches, launchesAt, launchesSrc, readWatch, watch as watchLaunch, unwatch as unwatchLaunch, setWatch, launchById, scrubOf } from '../sky/launches';
import { getHome, nextVisible, nextAny, compass as cmp16, fists as fistsOf } from '../sky/passes';
import { station, dockedLine } from '../sky/stations';
import { indexOfNorad } from '../sky/catalog';
import { canInstall, install, isInstalled, appBuild } from '../app-update';
import { themePref, setTheme } from '../theme';
import { setHome } from '../sky/passes';
import { P as exP } from '../explore/links.js';
import { dayLaunches } from './shared.js';

/** who is aboard, by name, the commander first; '' while the list has no names */
const crewLine = id => { const S = station(id), p = (S && S.people || []).slice().sort((a, b) => (/commander/i.test(b.role || '') ? 1 : 0) - (/commander/i.test(a.role || '') ? 1 : 0)); return p.map(x => x.name).join(', '); };

export default {
  nsSlide(d) {
    const el = this.nsEl; if (!el || !el.animate) return;
    const far = this.motionOn() ? 18 * d : 0;
    el.querySelectorAll('.nsx').forEach((x, i) => x.animate([{ opacity: 0, transform: 'translateX(' + far + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: i * 30, easing: 'cubic-bezier(.45,.05,.35,1)', fill: 'backwards' }));
    const w = el.querySelector('.nswish'); if (w && far) w.animate([{ transform: 'translateX(' + far * .6 + 'px)' }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.45,.05,.35,1)' });
  },
  /** the width the side window takes off the planet on a wide window (the globe, its contours and the pad's name centre
   * in what is left); none on a phone, in ambient, or when the window is narrow */
  // on very wide windows the side window grows (styles.css, smart scaling): the planet gives it the extra room too
  sideW() { const r = this.rootEl; if (!r || r.clientWidth < 900 || r.classList.contains('ambient')) return 0; const x = r.querySelector('.xcontent.xnow'), pw = x ? parseFloat(getComputedStyle(x).getPropertyValue('--pw')) || 0 : 0; return 426 + Math.max(0, pw - 516); },
  p2(n) { return String(n).padStart(2, '0'); },
  hms(s) { s = Math.max(0, Math.floor(s)); return [Math.floor(s / 3600), Math.floor(s % 3600 / 60), s % 60].map(n => this.p2(n)); },
  siteTime(ms, tz) { const d = new Date(ms + tz * 36e5); return this.p2(d.getUTCHours()) + ':' + this.p2(d.getUTCMinutes()); },
  siteDay(ms, tz) { const d = new Date(ms + tz * 36e5); return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]; },
  dayStr(d) { return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()] + ' ' + d.getDate(); },
  inStr(s) { if (s <= 0) return 'now'; const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return d ? d + ' d ' + h + ' h' : h ? h + ' h ' + m + ' m' : m ? m + ' min' : Math.floor(s) + ' s'; },
  /* the fuse's scale ("honest last day"): the last 24 h to scale over the top 70 % of the rail, then a break (70–80 %),
     then days 1–7 folded into the rest. Distance on the upper part means what it looks like. */
  frac(s) { const D = 86400; return s <= 0 ? 0 : s <= D ? .7 * s / D : Math.min(1, .8 + .2 * (s - D) / (6 * D)); },
  profile(t) { const e = x => x < 0 ? 0 : x > 1 ? 1 : x; if (t < 160) return [5800 * Math.pow(e(t / 160), 1.6), 65 * Math.pow(e(t / 160), 1.7)]; if (t < 520) { const k = (t - 160) / 360; return [5800 + 20700 * Math.pow(k, 1.3), 65 + 85 * (1 - Math.pow(1 - k, 2))]; } return [26600, 150 + 12 * Math.sin((t - 520) / 900)]; },
  renderVals() {
    const H = 3600, D = 86400, motion = this.props.motion ?? true, st = { ...this.state, watched: this.wmap() };
    const sc = this.props.scenario || 'Hours out (confirmed)';
    // Live: the real next launches; the named scenarios stay as test states
    const LE = sc === 'Live' ? liveEvents(st.start) : null, live0 = LE && LE.length ? LE : null;
    const S = live0 ? [live0[0].off, live0[0].base] : { 'Days out (NET)': [2 * D + 7 * H + 840, 'net'], 'Hours out (confirmed)': [5 * H + 760, 'conf'], 'Moved (2 h later)': [7 * H + 760, 'moved'], 'Final hour (GO)': [520, 'go'], 'Hold': [570, 'hold'], 'Liftoff (T+)': [-130, 'live'], 'Scrub': [D + 2 * H, 'scrub'], 'ISS pass in 4 min (Sky mode)': [5 * H + 760, 'conf'], 'Offline': [5 * H + 760, 'conf'] }[sc] || [5 * H + 760, 'conf'];
    const el = (st.now - st.start) / 1000;
    const home = getHome(), issK = catalog() ? (this.issK != null && this.issCat === catalog() ? this.issK : (this.issCat = catalog(), this.issK = indexOfNorad(25544))) : -1;
    const LP = (sc === 'Live' || sc.startsWith('ISS')) && home && issK >= 0 ? nextVisible(issK, st.now) : null; this.livePass = LP;
    const pDur = LP ? (LP.set - LP.rise) / 1000 : 330;
    const liveSky = sc === 'Live' && !!LP && st.passAlert && LP.rise - st.now < 240e3 && st.now < LP.set + 20e3;
    const passOff = st.skyPreview || sc.startsWith('ISS') ? 236 : LP ? (LP.rise - (liveSky ? st.skyStart : st.start)) / 1000 : 6 * H + 720;
    const sky = (sc.startsWith('ISS') || st.skyPreview || liveSky) && !st.skyLeft;
    const Lb = this.passLabels();
    const dark = !!this.props.dark || sky || (!!st.deepHall && st.tab === 'explore'), ambient = !!this.props.ambient || st.amb;
    const E = live0 || [
      { id: 'ss', name: 'Flight test', vehicle: 'Starship', site: 'Starbase, Texas', pad: 'STARBASE', lat: 25.997, lon: -97.157, tz: -6, tzn: 'CST', glyph: 'ic-rocket', off: S[0] },
      { id: 'f9', name: 'Starlink group', vehicle: 'Falcon 9', site: 'Cape Canaveral SLC-40', pad: 'CAPE CANAVERAL', lat: 28.56, lon: -80.58, tz: -5, tzn: 'EST', glyph: 'ic-rocket', off: 2 * D + 19 * H },
      { id: 'cr', name: 'ISS crew rotation', vehicle: 'Crew Dragon', site: 'Kennedy LC-39A', pad: 'KENNEDY', lat: 28.61, lon: -80.6, tz: -5, tzn: 'EST', glyph: 'ic-station', off: 3 * D + 22 * H },
      { id: 'el', name: 'Rideshare', vehicle: 'Electron', site: 'Māhia LC-1, New Zealand', pad: 'MĀHIA', lat: -39.26, lon: 177.86, tz: 13, tzn: 'NZDT', glyph: 'ic-rocket', off: 5 * D + 6 * H }
    ];
    const selEv = st.sel && E.find(e => e.id === st.sel);
    const pass = { id: 'iss', name: 'ISS pass', vehicle: 'ISS', site: 'Over home', glyph: 'ic-station', off: passOff };
    const ev = sky ? pass : selEv || E[0], heroIsNext = !selEv && !sky; this.curId = ev.id;
    const base = sky ? 'sky' : heroIsNext ? S[1] : 'net';
    const evStart = sky ? st.skyStart : st.start, rem = base === 'hold' ? ev.off : ev.off - (st.now - evStart) / 1000;
    const live = base === 'live' || (base !== 'hold' && rem <= 0 && heroIsNext);
    const status = live ? 'live' : base;
    const tms = evStart + ev.off * 1000, td = new Date(tms), up = sky && rem <= 0;
    const siteT = sky ? '' : this.siteTime(tms, ev.tz), localT = this.p2(td.getHours()) + ':' + this.p2(td.getMinutes());
    const day = sky ? '' : this.siteDay(tms, ev.tz);
    // your own day is named whenever it isn't the pad's day (21:36 in Florida is 01:36 Sunday in Berlin)
    const lday = this.dayStr(td) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][td.getMonth()], yours = (lday === day ? '' : this.dayStr(td).split(' ')[0] + ' ') + localT + ' your time';
    const words = { net: 'NET', conf: 'Confirmed', moved: 'Moved', go: 'Go', hold: 'Hold', live: 'Liftoff', scrub: ev.scrubKind === 'recycle' ? 'Recycled' : 'Scrubbed', sky: up ? 'Overhead' : 'Look ' + Lb.r };
    const details = {
      net: 'No earlier than ' + day + ', ' + siteT + ' ' + (ev.tzn || '') + ' \u00b7 ' + yours,
      conf: day + ' · ' + siteT + ' ' + (ev.tzn || '') + ' · ' + yours,
      moved: day + ' · ' + siteT + ' ' + (ev.tzn || '') + ' · was ' + (sky ? '' : this.siteTime(tms - 2 * H * 1000, ev.tz)),
      go: 'Final hour · window opens ' + siteT + ' ' + (ev.tzn || ''),
      hold: ev.live ? 'Holding · a new time follows when the team sets it' : 'Holding at T−00:09:30 · new time to come',
      live: 'Lifted off ' + siteT + ' ' + (ev.tzn || ''),
      scrub: (ev.live ? (ev.scrubWhy ? ev.scrubWhy.replace(/\.$/, '') : ev.scrubKind === 'recycle' ? 'Recycled' : 'Stood down') : 'Weather') + ' · next attempt NET ' + day + ', ' + siteT + ' ' + (ev.tzn || '') + (ev.live ? ' · ' + yours : ''),
      sky: 'Rises ' + localT + ' · ' + Math.max(1, Math.round(pDur / 60)) + ' min overhead · ' + Lb.he + '° high'
    };
    const cut = { net: '', conf: '', moved: 'pearl', go: 'lit', hold: 'amb', live: 'lit', scrub: 'rose', sky: 'lit' }[status];
    let cells = [], prefix = live ? 'T+' : 'T−', cdLabel;
    const t = live || up ? Math.abs(rem) : rem;
    if (!live && t >= D) {
      const d = String(Math.floor(t / D)), h = this.p2(Math.floor(t % D / H));
      cells = [...d.split('').map(c => ({ t: c, cls: 'dg' })), { t: 'd', cls: 'un' }, ...h.split('').map(c => ({ t: c, cls: 'dg' })), { t: 'h', cls: 'un' }];
      cdLabel = 'T minus ' + d + ' days ' + h + ' hours';
    } else {
      const p = this.hms(t);
      p.forEach((g, i) => { if (i) cells.push({ t: ':', cls: 'co' }); g.split('').forEach(c => cells.push({ t: c, cls: 'dg' })); });
      cdLabel = (live ? 'T plus ' : 'T minus ') + p.join(':');
    }
    cells = cells.map((c, i) => ({ ...c, k: i }));
    const evs = [[0, 'Liftoff'], [62, 'Max Q'], [160, 'Hot staging'], [175, 'Boostback'], [420, 'Booster catch'], [520, 'Ship engine cutoff'], [2900, 'Entry']];
    let tile = null, subLine = '';
    if (live) {
      const T = Math.abs(rem), [v, a] = this.profile(T), nx = evs.find(e => e[0] > T) || evs[evs.length - 1], ni = Math.max(0, nx[0] - T);
      const ph = T < 160 ? 'Ascent' : T < 175 ? 'Hot staging' : T < 520 ? 'Ship ascent · booster return' : 'Coast';
      subLine = ph;
      tile = { speed: Math.round(v).toLocaleString('en-GB'), alt: a.toFixed(1), next: nx[1], nextIn: Math.floor(ni / 60) + ':' + this.p2(Math.floor(ni % 60)), prog: Math.min(100, T / 600 * 100).toFixed(1) + '%', ticks: [[0, 'Liftoff', 'none'], [160, 'Staging', 'translateX(-50%)'], [520, 'Cutoff', 'translateX(-100%)']].map(([s, label, tx]) => ({ x: (s / 600 * 100).toFixed(1) + '%', label, tx })) };
    }
    else if (status === 'hold') subLine = 'Clock stopped';
    else if (status === 'net') subLine = 'Time may move · seconds show in the last day';
    else if (status === 'scrub') subLine = 'Counting to the next attempt';
    else if (status === 'sky') subLine = 'Sunlit, sky dark · screen dimmed for your eyes';
    else subLine = 'Window ' + siteT + '–' + this.siteTime(tms + 2 * H * 1000, ev.tz) + ' ' + ev.tzn;
    // the fuse
    const gauge = (this.props.fuse || '01 Fuse').startsWith('01');
    const f = live ? 0 : this.frac(rem), green = status === 'go' || live || status === 'sky';
    const sparkTop = 'calc(46px + ' + f.toFixed(4) + ' * (100% - 76px))';
    const fuseTag = live ? 'Lifted off' : status === 'hold' ? 'Holding' : status === 'sky' ? (up ? 'Look up' : this.inStr(rem) + ' to rise') : status === 'scrub' ? this.inStr(rem) + ' to next try' : this.inStr(rem) + ' to liftoff';
    // marks keep at least 18 px apart: on a short gauge the less useful ones step aside (1 h and 1 day stay longest)
    const fzH = this.fzH || 400, kept = [];
    for (const [label, s] of [['1 day', D], ['6 h', 6 * H], ['12 h', 12 * H], ['7 d', 7 * D], ['18 h', 18 * H], ['3 h', 3 * H], ['3 d', 3 * D]]) { const y = 46 + this.frac(s) * (fzH - 76); if (kept.every(k => Math.abs(k.y - y) >= 18)) kept.push({ label, s, y }); }
    /* the lit (burnt) part runs from the spark down, skipping the break; the "to scale / folded" note steps aside for the spark */
    const upper = f <= .7, foldTop = 'calc(46px + .8 * (100% - 76px))', foldNote = Math.abs((f - .75) * (fzH - 76)) > 44;
    const marks = kept.sort((a, b) => b.s - a.s).map(({ label, s }) => ({ label, top: 'calc(46px + ' + this.frac(s).toFixed(4) + ' * (100% - 76px))' }));
    const pearlLine = dark ? 'linear-gradient(90deg,rgba(255,255,255,0),rgba(236,232,223,.55) 35%,#fff)' : 'linear-gradient(90deg,rgba(184,166,224,0),#b8a6e0 30%,#7fd1ae 65%,#f2b48f)';
    const greenLine = 'linear-gradient(90deg,rgba(63,224,138,0),#3fe08a 40%,#8ff7bf)';
    const amberLine = 'linear-gradient(90deg,rgba(240,180,90,0),#f0b45a 50%,#ffd28c)';
    const lineBg = gauge ? (green ? greenLine : status === 'hold' ? amberLine : pearlLine) : '#141617';
    const lineShadow = gauge ? (green ? '0 0 10px rgba(63,224,138,.6)' : status === 'hold' ? '0 0 8px rgba(240,180,90,.5)' : dark ? '0 0 8px rgba(255,255,255,.25)' : '0 1px 0 rgba(36,48,44,.22),0 0 12px rgba(184,166,224,.6)') : (green ? 'inset 0 1.2px 1.5px -.3px rgba(160,250,205,.95),inset 0 -1.2px 1.5px -.3px rgba(63,224,138,.9),0 0 8px rgba(63,224,138,.55)' : '0 1px 0 rgba(255,255,255,.85)');
    const glowBg = green
      ? (dark ? 'radial-gradient(50% 50% at calc(100% - 60px) 50%,rgba(63,224,138,.3),rgba(63,224,138,0) 70%)' : 'radial-gradient(50% 50% at calc(100% - 60px) 50%,rgba(63,224,138,.2),rgba(127,209,174,.08) 45%,rgba(127,209,174,0) 75%)')
      : (dark ? 'radial-gradient(50% 50% at calc(100% - 60px) 50%,rgba(255,255,255,.12),rgba(184,166,224,.05) 50%,rgba(0,0,0,0) 75%)' : 'radial-gradient(50% 50% at calc(100% - 60px) 50%,rgba(184,166,224,.26),rgba(127,209,174,.14) 40%,rgba(242,180,143,.07) 60%,rgba(242,180,143,0) 78%)');
    const hazeBg = dark ? 'radial-gradient(75% 70% at 50% 72%,rgba(255,255,255,.06),rgba(0,0,0,0) 100%)' : 'radial-gradient(75% 70% at 50% 72%,rgba(184,166,224,.2),rgba(127,209,174,.1) 55%,rgba(242,180,143,0) 100%)';
    // the planet's edge at T0 (texture render; a gradient stands in until it loads)
    if (!sky) this.lp = { lat: ev.lat, lon: ev.lon, t: tms, dark };
    const sunEl = (lat, lon, ms) => { const d = new Date(ms), r = Math.PI / 180, doy = Math.floor((ms - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5), dec = 23.44 * Math.sin(2 * Math.PI * (284 + doy) / 365) * r, h = d.getUTCHours() + d.getUTCMinutes() / 60, ha = (h + lon / 15 - 12) * 15 * r, la = lat * r; return Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha)) / r; };
    const lerp = (a, b, k) => '#' + [0, 2, 4].map(j => Math.round(parseInt(a.substr(j + 1, 2), 16) * (1 - k) + parseInt(b.substr(j + 1, 2), 16) * k).toString(16).padStart(2, '0')).join('');
    let limbBg = '', padLabel = '';
    if (!sky) {
      const N = 24, els = []; for (let i = 0; i <= N; i++) els.push(sunEl(ev.lat, ev.lon + (i / N - .5) * 180, tms));
      limbBg = 'linear-gradient(90deg,' + els.map((e, i) => (dark ? lerp('#1a1d1e', '#3d4244', Math.min(1, Math.max(0, (e + 18) / 24))) : lerp('#c4c0b6', '#fbfaf7', Math.min(1, Math.max(0, (e + 18) / 24)))) + ' ' + (i / N * 100).toFixed(1) + '%').join(',') + ')';
      const pe = els[N / 2], lh = new Date(tms + ev.tz * 36e5).getUTCHours();
      padLabel = ev.pad + ' · T0 ' + siteT + ' · ' + (pe >= 0 ? 'daylight' : pe >= -6 ? (lh < 12 ? 'dawn' : 'dusk') : 'night');
    }
    const pad = st.texOn && st.pad;
    const pinX = pad ? pad.x.toFixed(1) + 'px' : '50%', pinY = pad ? pad.y.toFixed(1) + 'px' : '34px', padLabelTop = pad ? (pad.y + 12).toFixed(1) + 'px' : '50px';
    { const rise = sky ? tms : st.start + passOff * 1000, hm = ms => { const d = new Date(ms); return this.p2(d.getHours()) + ':' + this.p2(d.getMinutes()); }; this.skyArgs = { kind: +String(this.props.chart || '01').slice(0, 2) || 1, q: up ? Math.min(1, -rem / pDur) : 0, dark: true, cardDark: dark, times: LP ? [hm(rise), hm(rise + (LP.max - LP.rise)), hm(rise + (LP.set - LP.rise))] : [hm(rise), hm(rise + 165e3), hm(rise + 330e3)] }; }
    const skyBead = (() => { const q = up ? Math.min(1, -rem / 300) : 0, a = (1 - q) * (1 - q), b = 2 * q * (1 - q), c = q * q; return { x: (a * 368 + b * 210 + c * 40).toFixed(1), y: (a * 126 + b * -30 + c * 120).toFixed(1) }; })();
    // alerts
    const w = st.watched[ev.id];
    const isWebcast = heroIsNext && (status === 'go' || live);
    const leadL = ['10 min', '1 h', '1 day'], leadChips = leadL.map((l, i) => ({ label: l, on: st.lead === i ? 'true' : 'false', ti: st.lead === i ? '0' : '-1', pick: () => { if (i !== st.lead) this.setState({ lead: i, leadFrom: st.lead, leadN: st.leadN + 1 }); } }));
    const bd = Math.abs(st.lead - st.leadFrom), bdur = this.reduce ? 0 : Math.min(.42, .18 + .1 * bd), SC = 'cubic-bezier(.45,.05,.35,1)';
    const beadStyle = 'left: calc(' + st.lead + ' * 100% / 3 + 13px); top: 14px; transition: left ' + bdur.toFixed(2) + 's ' + SC + '; animation: ' + (st.leadN ? (st.leadN % 2 ? 'beadA' : 'beadB') + ' ' + bdur.toFixed(2) + 's ' + SC : 'none');
    const flip = k => () => { if (String(ev.id).startsWith('ll:')) setWatch(ev.id.slice(3), { ['n' + k]: !(w && w[k]) }); };
    const alertRows = [['moved', 'When the time moves', 'Earlier or later, with the new time'], ['hold', 'Hold or scrub', 'With the reason, when one is given']].map(([k, label, desc]) => ({ label, desc, on: w && w[k] ? 'true' : 'false', flip: flip(k), ...this.swH(k) }));
    const nOn = w ? (w.moved ? 1 : 0) + (w.hold ? 1 : 0) + 1 : 0;
    let banner = null;
    if (sc === 'Offline') banner = { cut: 'amb', title: 'Offline.', text: 'Last updated 2 h ago. Times and the countdown keep running.', act: null };
    else if (sc.startsWith('Moved') && !st.movedSeen) banner = { cut: 'pearl', title: 'Moved 2 h later.', text: 'Now ' + this.siteTime(tms, ev.tz) + ' ' + ev.tzn + ', was ' + this.siteTime(tms - 2 * H * 1000, ev.tz) + '.', act: () => this.setState({ movedSeen: true }), actLabel: 'Seen' };
    else if (sky) banner = { cut: 'lit', title: 'Sky mode.', text: 'Dimmed so your eyes stay used to the dark.', act: () => this.setState({ skyLeft: true, skyPreview: false }), actLabel: 'Leave' };
    const mkRow = e => { const d = new Date(st.start + e.off * 1000), wd = st.watched[e.id]; return { ...e, when: this.dayStr(d) + ' · ' + this.p2(d.getHours()) + ':' + this.p2(d.getMinutes()), inTxt: wd ? 'Watching' : 'in ' + this.inStr(e.off - el), tagColor: wd ? (dark ? '#8ff7bf' : '#157a47') : 'var(--q)', pick: () => this.setState({ sel: e.id === 'ss' ? null : e.id, skyPreview: false }) }; };
    const rows = E.filter(e => e.id !== ev.id).map(mkRow);
    // the side window (N2): the launch after the hero as a tall slice with its rocket, and the coming week as an island of
    // bars in 3-hour slots (dim: gone; tall: launches; lit: the slice's), with the next few listed under it
    // the slice browses the coming launches in time order: its number is the launch's place in that order (01 is the very
    // next), it starts on the one after the hero, and ‹ › (or a swipe, or the arrow keys) step through, skipping the hero
    // (a longer queue than the hero's four: the whole coming fortnight, up to twelve)
    const QE = live0 ? (liveEvents(st.start, Date.now(), 12) || E) : E;
    const heroI = QE.findIndex(e => e.id === ev.id), nE = QE.length, okI = i => i >= 0 && i < nE && i !== heroI;
    let si = st.nsI != null && okI(Math.min(st.nsI, nE - 1)) ? Math.min(st.nsI, nE - 1) : heroI + 1;
    if (!okI(si)) si = [...QE.keys()].find(okI) ?? -1;
    const stepI = d => { let j = si + d; if (j === heroI) j += d; return okI(j) ? j : null; };
    const nx = si >= 0 ? mkRow(QE[si]) : null, lNx = nx && String(nx.id).startsWith('ll:') ? launchById(nx.id.slice(3)) : null;
    const dhm = s => { if (s <= 0) return 'now'; const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return (d ? d + 'd ' : '') + (d || h ? h + 'h ' : '') + this.p2(m) + 'm'; };
    const go = d => { const j = stepI(d); if (j == null) return; this.setState({ nsI: j }, () => this.nsSlide(d)); };
    const nslice = nx ? { name: lNx && /starship/i.test(lNx.rocket || '') && /flight\s*\d+/i.test(lNx.mission || '') ? eventTitle(lNx) : nx.name, sub: nx.vehicle, site: nx.site, cd: dhm(nx.off - el), when: nx.when.toUpperCase(), rocket: lNx ? lNx.rocket : nx.vehicle,
      num: this.p2(si + 1), of: this.p2(nE), lead: si === heroI + 1 ? 'Next up' : si < heroI ? 'Earlier' : 'Coming up',
      canPrev: stepI(-1) != null, canNext: stepI(1) != null, prev: e => { e.stopPropagation(); go(-1); }, next: e => { e.stopPropagation(); go(1); },
      // open it in the hero; the slice moves on to the one after it
      pick: () => { if (this.nsSwiped) { this.nsSwiped = false; return; } nx.pick(); this.setState({ nsI: null }); },
      key: e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); go(e.key === 'ArrowLeft' ? -1 : 1); } },
      // a sideways swipe steps (and doesn't open); an upward or downward one is left to the page's scroll
      pdown: e => { this.nsP = { x: e.clientX, y: e.clientY }; this.nsSwiped = false; },
      pup: e => { const p0 = this.nsP; this.nsP = null; if (!p0) return; const dx = e.clientX - p0.x, dy = e.clientY - p0.y; if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.4) { this.nsSwiped = true; go(dx < 0 ? 1 : -1); setTimeout(() => { this.nsSwiped = false; }, 350); } },
      pcancel: () => { this.nsP = null; },
      label: 'Launch ' + (si + 1) + ' of ' + nE + ': ' + nx.name + ', ' + nx.vehicle + ', ' + nx.when + ', in ' + this.inStr(nx.off - el) + '. Opens it above.' } : null;
    const week = (() => {
      const d0 = new Date(st.now); d0.setHours(0, 0, 0, 0); const t0 = d0.getTime(), slot = 3 * 36e5, n = 56, seen = new Set();
      const all = sc === 'Live' ? [...allLaunches(), ...recentLaunches()].map(l => ({ t: Date.parse(l.net), id: 'll:' + l.id })) : E.map(e => ({ t: st.start + e.off * 1000, id: e.id }));
      const inW = all.filter(x => x.t >= t0 && x.t < t0 + n * slot && !seen.has(x.id) && seen.add(x.id)).sort((a, b) => a.t - b.t), cnt = Array(n).fill(0), nowI = (st.now - t0) / slot;
      inW.forEach(x => cnt[Math.floor((x.t - t0) / slot)]++);
      const lit = nx ? Math.floor((st.start + nx.off * 1000 - t0) / slot) : -1, list = rows.slice(1, 4), shown = new Set([ev.id, nx && nx.id, ...list.map(r => r.id)]);
      const left = inW.filter(x => x.t >= st.now).length;
      // the week as a plan, for wide windows: every launch under its own day, three to a day and the rest as a number
      const plan = Array.from({ length: 7 }, (_, k) => { const a = new Date(d0), b = new Date(d0); a.setDate(d0.getDate() + k); b.setDate(d0.getDate() + k + 1); const day = a.toLocaleDateString('en', { weekday: 'long' }), of = inW.filter(x => x.t >= +a && x.t < +b);
        return { day, more: of.length > 3 ? of.length - 2 : 0, items: of.slice(0, of.length > 3 ? 2 : 3).map(x => { const L = x.id.startsWith('ll:') && launchById(x.id.slice(3)), e = E.find(y => y.id === x.id), firm = !L || ['SEC', 'MIN', 'HR'].includes(L.prec), d = new Date(x.t);
          return { name: L ? (/unknown|tbd/i.test(L.mission || '') ? String(L.rocket || '').replace(/\s+Block\s*\d+$/i, '') : (/starship/i.test(L.rocket || '') ? eventTitle(L) : L.mission || L.name)) : e ? e.name : '', at: firm ? this.p2(d.getHours()) + ':' + this.p2(d.getMinutes()) : '', cls: nx && x.id === nx.id ? 'nxt' : x.t < st.now ? 'did' : '', pick: () => { const r = rows.find(y => y.id === x.id); if (r && r.pick) r.pick(); else if (L) this.navGo({ tab: 'launches', launch: L.id }, 'Now'); } }; }) }; });
      return { bars: cnt.map((c, i) => ({ cls: i === lit ? 'lit' : c ? (t0 + (i + 1) * slot <= st.now ? 'did' : 'up') : i + 1 <= nowI ? 'past' : '', h: i === lit ? 100 : c ? Math.min(100, 46 + 18 * c) : 0 })),
        days: Array.from({ length: 7 }, (_, k) => { const d = new Date(d0); d.setDate(d0.getDate() + k); return [['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()], d.getDate()]; }), nowX: (nowI / n * 100).toFixed(2) + '%', left, total: inW.length, list, plan,
        more: inW.filter(x => x.t >= st.now && !shown.has(x.id)).length, aria: left + ' launches still to come in the next 7 days, ' + inW.length + ' in all' };
    })();
    // the day of the next pass in one word: an early one tomorrow is still "tonight" until 4 in the morning
    const passDay = (() => { if (!LP) return 'tonight'; const d = new Date(LP.rise), h = d.getHours(), dd = Math.round((new Date(d.toDateString()) - new Date(new Date(st.now).toDateString())) / 864e5); return dd === 0 && h >= 12 || dd === 1 && h < 4 ? 'tonight' : dd === 0 ? 'today' : dd === 1 ? 'tomorrow' : d.toLocaleDateString('en', { weekday: 'short' }); })();
    const pt = new Date(st.start + passOff * 1000);
    const leadTxt = ['10 min', '1 h', '1 day'][st.lead], okC = dark ? '#8ff7bf' : '#157a47';
    // every launch you watch (not only this week's), soonest first; a tap opens it here if it's in the strip, else in Launches
    const WS = readWatch(), watchRows = Object.keys(WS).map(id => launchById(id)).filter(L => L && !(['Success', 'Failure', 'Partial Failure'].includes(L.status) && Date.now() - Date.parse(L.net) > 86400e3)).sort((a, b) => Date.parse(a.net) - Date.parse(b.net)).map(L => {
      const eid = 'll:' + L.id, e = E.find(x => x.id === eid), d = new Date(L.net), ws = WS[L.id] || {}, wd = st.watched[eid] || {}, n = 1 + (wd.moved ? 1 : 0) + (wd.hold ? 1 : 0), firm = L.prec === 'SEC' || L.prec === 'MIN' || L.prec === 'HR';
      const moved = ws.calNet && ws.calNet !== L.net, lsc = scrubOf(L, st.now), hold = L.status === 'Hold' && !lsc, nm = (/unknown|tbd/i.test(L.mission || '') ? (L.providerAbbr || '') : (L.mission || L.name)), rk = String(L.rocket || '').replace(/\s+Block\s*\d+$/i, '');
      return { tag: moved ? 'Moved' : lsc ? (lsc.kind === 'recycle' ? 'Recycled' : 'Scrubbed') : hold ? 'Hold' : ws.cal ? 'In calendar' : 'Watching', name: rk + ' · ' + nm, when: this.dayStr(d) + (firm ? ' · ' + this.p2(d.getHours()) + ':' + this.p2(d.getMinutes()) : ' · NET') + ' · ' + (String(L.site || '').split(',')[0]), cut: e && e.id === ev.id ? cut : '', tagColor: moved || lsc || hold ? (this.props.dark ? '#f0b45a' : '#7a5200') : okC, alerts: n + (n === 1 ? ' alert' : ' alerts') + ' · ' + leadTxt,
        pick: () => { if (e) this.setState({ sel: e.id, skyPreview: false }); else this.navGo({ tab: 'launches', launch: L.id }, 'Now'); } };
    });
    if (st.passAlert && (sc !== 'Live' || LP)) watchRows.push({ tag: 'Alert on', name: 'ISS pass · ' + passDay, when: this.p2(pt.getHours()) + ':' + this.p2(pt.getMinutes()) + ' · rises ' + Lb.r + ' · ' + Lb.he + '° high', cut: 'pearl', tagColor: okC, alerts: '1 alert · 5 min', pick: () => this.setState({ skyPreview: true, skyLeft: false, skyStart: Date.now(), sel: null }) });
    // ---------- In orbit ----------
    const tab = st.tab || 'now', tabOrbit = tab === 'orbit', tabLaunches = tab === 'launches', tabExplore = tab === 'explore';
    let rp = null, od = null, orows = [];
    if (tabOrbit) {
      const OB = this.orbObjs(), tn = Date.now(), deg = Math.PI / 180, ll = o => { const p = this.satPos(o, tn), la = Math.asin(p[2] / Math.hypot(...p)) / deg, lo = Math.atan2(p[1], p[0]) / deg; return Math.abs(la).toFixed(0) + '°' + (la >= 0 ? 'N' : 'S') + ' ' + Math.abs(lo).toFixed(0) + '°' + (lo >= 0 ? 'E' : 'W'); };
      const spd = o => o.spd || Math.round(Math.sqrt(398600.4 / (6371 + o.alt)) * 3600 / 100) * 100, pt0 = new Date(st.start + passOff * 1000), ptx = this.p2(pt0.getHours()) + ':' + this.p2(pt0.getMinutes());
      const PASS = { iss: ['lit', 'Visible tonight', 'at ' + ptx + ', up to 64° in the SSW.', () => this.navGo({ tab: 'now' })], css: ['pearl', 'Next visible Fri,', 'at 18:05, up to 32° in the SW.', null], hst: ['', 'Not visible from home.', 'Its orbit stays south of about 33° north.', null] };
      const o = OB.find(x => x.id === st.osel), cat = catalog(), nSL = cat ? (cat.counts.starlink || 0).toLocaleString('en') : '7,600+';
      if (o && o.cat != null) {
        const hm2 = ms => { const d = new Date(ms), tod = new Date().toDateString() === d.toDateString() || (ms - Date.now() < 18 * 3600e3 && d.getHours() < 6); return (tod ? '' : d.toLocaleDateString('en', { weekday: 'short' }) + ' ') + this.p2(d.getHours()) + ':' + this.p2(d.getMinutes()); };
        if (!home) PASS[o.id] = ['', 'Where is home?', 'Set it to see when it crosses your sky.', () => this.homeFlow(), 'Set home'];
        else {
          const nv = nextVisible(o.cat), na = nv ? null : nextAny(o.cat);
          if (nv) { const soon = nv.rise - Date.now() < 20 * 3600e3, fi = fistsOf(nv.maxEl); PASS[o.id] = [soon ? 'lit' : 'pearl', (soon ? 'Visible ' : 'Next visible ') + hm2(nv.rise) + ',', 'up to ' + Math.round(nv.maxEl) + '° in the ' + cmp16(nv.maxAz) + '.', o.id === 'iss' && soon ? () => this.navGo({ tab: 'now' }) : null, 'Tonight'];
          } else PASS[o.id] = ['', 'Not visible in the next 4 days.', na ? 'It crosses at ' + hm2(na.rise) + ', in daylight or Earth’s shadow.' : 'It never climbs above 10° from home.', null];
        }
      }
      if (o && !PASS[o.id]) PASS[o.id] = ['', o.kind + (o.norad ? ' · NORAD ' + o.norad : ''), o.cospar ? '· launch ID ' + o.cospar : '', null];
      const LPs = this.lpSel();
      if (LPs) { od = this.lpOd(LPs); if (st.rpm) rp = { L: LPs, start: this.rpStart, onTime: od.rpTime, onExit: this.exitRpFn || (this.exitRpFn = () => this.exitRp()), key: LPs.l.id + ':' + (st.rpEpoch || 0) }; }
      else if (o) od = { name: o.name, kind: o.kind + (o.crew ? ' · ' + o.crew + ' aboard' : o.crew == null ? '' : ' · uncrewed'), /* crew comes only from the hourly feed: no number at all beats an invented one */ facts: [{ k: 'Height', v: o.alt, u: 'km' }, { k: 'Speed', v: spd(o).toLocaleString('en'), u: 'km/h' }, { k: 'Once round', v: o.P.toFixed(1), u: 'min' }, { k: 'Orbit tilt', v: o.inc.toFixed(1), u: '°' }], over: 'Now over ' + ll(o), hasChips: o.chips.length > 0, chips: o.chips, chipTitle: o.chipTitle || '', passCut: PASS[o.id][0], passT: PASS[o.id][1], passD: PASS[o.id][2], passBtn: PASS[o.id][4] || 'Tonight', passAct: PASS[o.id][3] };
      else if (st.osel === 'none') {
        const crew = OB.filter(x => x.crew).length, nG = this.groupDefs().filter(d => { const g2 = this.groupStats(d[2]); return g2 && g2.n; }).length;
        od = { name: 'Everything in orbit', kind: 'Live · every craft drawn', facts: [{ k: 'In orbit', v: cat ? cat.n.toLocaleString('en') : '–', u: '' }, { k: 'Starlink', v: cat ? (cat.counts.starlink || 0).toLocaleString('en') : '–', u: '' }, { k: 'Crewed stations', v: crew, u: '' }, { k: 'Groups', v: nG, u: '' }],
          over: 'Tap a dot, or pick one from the list', hasChips: false, chips: [], chipTitle: '', passCut: '', passT: 'Nothing chosen.', passD: 'Pick a craft to follow it and see when it passes over.', passAct: null };
      }
      else {
        // a family: Starlink (with its shells) or any other group of craft
        const gid = st.osel === 'stl' || !st.osel ? 'g:starlink' : st.osel, d = this.groupDefs().find(x => x[0] === gid) || this.groupDefs()[0], gsx = this.groupStats(d[2]);
        const shells = gid === 'g:starlink' && cat ? cat.shells : [], sh = shells.find(x => x.id === st.shell);
        const n = sh ? sh.n : gsx ? gsx.n : 0, lo = sh ? sh.alt : gsx ? gsx.lo : 0, hi = sh ? sh.alt : gsx ? gsx.hi : 0;
        od = { name: d[1], kind: (gid === 'g:starlink' ? 'Constellation' : 'Group') + ' · every craft drawn', facts: [{ k: 'In orbit', v: n.toLocaleString('en'), u: '' }, { k: gid === 'g:starlink' ? 'Shells' : 'Families', v: gid === 'g:starlink' ? shells.filter(x => x.key !== 'move' && x.key !== 'other').length : d[2].length, u: '' }, { k: 'Height', v: lo === hi ? '~' + lo.toLocaleString('en') : lo.toLocaleString('en') + '–' + hi.toLocaleString('en'), u: 'km' }, { k: 'Orbit tilt', v: sh ? sh.inc.toFixed(1) : gsx ? Math.round(gsx.il) + '–' + Math.round(gsx.ih) : '–', u: '°' }],
          over: d[4] || (gid === 'g:starlink' ? 'Trains are brightest a day or two after a launch' : 'Tap any dot to see that craft'), hasChips: false, chips: [], chipTitle: '', passCut: '', passT: 'Tap a dot', passD: 'to follow one craft and see when it passes over.', passAct: null,
          dd: shells.length ? { open: !!st.ddOpen, label: 'Shell', value: sh ? sh.label : 'All Starlink', toggle: () => { const open = !st.ddOpen; this.setState({ ddOpen: open }); if (open) { const off = ev => { if (ev.target.closest && ev.target.closest('.udd')) return; document.removeEventListener('pointerdown', off, true); this.setState({ ddOpen: false }); }; setTimeout(() => document.addEventListener('pointerdown', off, true), 0); } },
            opts: [{ id: -1, label: 'All Starlink', sub: (cat.counts.starlink || 0).toLocaleString('en') + ' craft' }, ...shells.map(x => ({ id: x.id, label: x.label, sub: x.n.toLocaleString('en') + ' · ' + x.sub }))].map((x, i, all) => { const on = x.id === st.shell; return { ...x, on, cls: on ? 'on' : '', pick: () => this.setState({ shell: x.id, ddOpen: false }), delay: '0ms' }; }) } : null };
        if (od.dd) { const si = od.dd.opts.findIndex(x => x.on); od.dd.sel = si; od.dd.opts.forEach((x, i) => x.delay = (Math.abs(i - si) * 25) + 'ms'); }
      }
      const pick = id => () => { this.setState({ osel: id, ddOpen: false }); if (this.gv) { this.gv.fly = id !== 'stl' && !id.startsWith('g:'); this.gv.touch = performance.now(); } };
      const eye = (id, name) => { const hid = this.isHidden(id); return { hideId: id, hidden: hid, eyeIc: hid ? 'ic-eye-off' : 'ic-eye', eyeLabel: (hid ? 'Show ' : 'Hide ') + name, eyeOn: hid ? 'false' : 'true', toggleEye: e => { e.stopPropagation(); this.toggleHide(id); } }; };
      const gRows = cat ? this.groupDefs().filter(d => d[0] !== 'g:starlink').map(d => { const g2 = this.groupStats(d[2]); return g2 && g2.n ? { name: d[1], sub: g2.n.toLocaleString('en') + ' in orbit' + (d[4] ? ' · ' + d[4] : ''), alt: g2.lo === g2.hi ? g2.lo + ' km' : g2.lo.toLocaleString('en') + '–' + g2.hi.toLocaleString('en') + ' km', pos: 'live', dot: d[3], on: st.osel === d[0] ? 'true' : 'false', cls: (st.osel === d[0] ? 'sunk' : 'raised') + (this.isHidden(d[0]) ? ' ohid' : ''), pick: pick(d[0]), ...eye(d[0], d[1]) } : null; }).filter(Boolean) : [];
      const wl = readWatch(), soonL = dayLaunches().filter(x => (Date.parse(x.net) > Date.now() - 2 * 3600e3 || inPlan(x)) && x.lat != null).sort((a, b) => (wl[b.id] ? 1 : 0) - (wl[a.id] ? 1 : 0) || Date.parse(a.net) - Date.parse(b.net)).filter((x, i) => wl[x.id] || i === 0).slice(0, 3);
      const lRows = soonL.map(x => { const dtS = (Date.parse(x.net) - Date.now()) / 1000, id = 'L:' + x.id; return { name: x.mission || x.rocket, sub: 'Launch · ' + (x.rocket || '').replace(/ Block \d+$/, '') + (wl[x.id] ? ' · watching' : ''), alt: dtS > 0 ? 'T−' + this.inStr(dtS) : 'T+' + this.inStr(-dtS), pos: 'path', dot: 'x', on: st.osel === id ? 'true' : 'false', cls: st.osel === id ? 'sunk' : 'raised', pick: () => this.openPath(x.id) }; });
      orows = lRows.concat(OB.map(x => ({ name: x.name, sub: x.crew ? x.crew + ' aboard · ' + x.chips.length + ' docked' : x.kind, alt: x.alt + ' km', pos: ll(x), dot: x.dot, on: st.osel === x.id ? 'true' : 'false', cls: (st.osel === x.id ? 'sunk' : 'raised') + (this.isHidden(x.id) ? ' ohid' : ''), pick: pick(x.id), ...eye(x.id, x.name) }))
        .concat([{ name: 'Starlink', sub: nSL + ' in orbit · all drawn', alt: (() => { const g2 = this.groupStats(['starlink']); return g2 ? g2.lo + '–' + g2.hi + ' km' : '340–570 km'; })(), pos: cat ? 'live' : 'sample shown', dot: 's', on: st.osel === 'stl' ? 'true' : 'false', cls: (st.osel === 'stl' ? 'sunk' : 'raised') + (this.isHidden('g:starlink') ? ' ohid' : ''), pick: pick('stl'), ...eye('g:starlink', 'Starlink') }, ...gRows,
          ...(() => { const ssE = live0 ? nextOf(/starship/i, st.start) : E[0]; return ssE ? [{ name: 'Starship', sub: 'Not in orbit · next flight', alt: '—', pos: 'in ' + this.inStr(ssE.off - el), dot: 'x', on: 'false', cls: 'raised', pick: () => this.navGo({ tab: 'explore', path: 'vehicle/starship' }) }] : []; })()]));
    }
    const oqHits = tabOrbit && st.oq ? find(st.oq, 12) : [];
    const oqRows = oqHits.map(k => { const c = catalog(); return { name: this.catObj(k).name, sub: (GROUP_LABEL[c.groups[c.group[k]]] || 'Satellite') + ' · NORAD ' + c.norad[k], pick: () => this.pickCat(k) }; });
    const tabs = [['now', 'Now', 'ic-clock'], ['launches', 'Launches', 'ic-calendar'], ['orbit', 'In orbit', 'ic-globe'], ['explore', 'Explore', 'ic-explore']].map(([id, label, ic]) => ({ label, ic, cur: id === (st.tab || 'now') ? 'page' : 'false', weight: id === (st.tab || 'now') ? 600 : 400, seam: id === (st.tab || 'now') ? 'seam lit' : '', seamLit: id === (st.tab || 'now') ? 'lit' : '', go: () => this.tabGo(id) }));
    const perm = (() => { try { return Notification.permission; } catch (e) { return 'unsupported'; } })();
    const tp = themePref(), home2 = getHome();
    const themeRows = [['light', 'Light', 'ic-sun'], ['dark', 'Dark', 'ic-moon'], ['auto', 'Match system', 'ic-auto']].map(([id, label, ic]) => ({ label, ic, on: tp === id ? 'true' : 'false', cls: tp === id ? 'on' : '', pick: () => { setTheme(id); this.closeMore(); } }));
    return {
      ret: st.closeOn && tabOrbit ? { label: 'Globe', back: () => this.leaveClose() } : st.ret ? { label: st.ret.label, back: () => this.backRet() } : null,   // Back goes one step: ship to globe, then globe to the page it came from
      Pal: this.lazy.Palette || null, ExploreC: this.lazy.Explore || null, palOpen: !!st.pal, palScope: st.palScope || 'all', closePal: () => this.setState({ pal: false }), palFrom: this.palFrom || null, motionOn: this.motionOn(), openOrbitSearch: () => this.openPal('orbit'),
      aboutOpen: !!(st.about || st.aboutClosing), aboutIn: !!st.aboutIn, aboutClosing: !!st.aboutClosing, aboutPanelRef: this.sheetPanelRef('about'), aboutScrimRef: this.sheetScrimRef('about'), openAbout: () => this.openAbout(), closeAbout: () => this.closeAbout(), ambFromMenu: () => { this.closeMore(); this.enterAmb(); },
      aboutData: !(st.about || st.aboutClosing) ? null : (() => { const la = launchesAt(), c = catalog(), t = ms => new Date(ms).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); return { launches: la ? 'checked ' + t(Date.parse(la)) : 'not loaded yet', orbits: c ? c.n.toLocaleString('en') + ' craft · elements from ' + t(Date.parse(c.at)) : 'not loaded yet', build: appBuild() || 'this version', mac: /Mac|iPhone|iPad/.test(navigator.platform || '') }; })(),
      nav: { launches: () => this.navGo({ tab: 'launches' }, 'Now'), watching: () => { try { sessionStorage.setItem('apogee.lview', 'watch'); } catch (e) {} this.navGo({ tab: 'launches' }, 'Now'); }, results: () => { try { sessionStorage.setItem('apogee.lview', 'res'); } catch (e) {} this.navGo({ tab: 'launches' }, 'Now'); }, orbit: () => this.navGo({ tab: 'orbit', osel: 'iss' }, 'Now'), globe: () => this.navGo({ tab: 'orbit', osel: 'none' }, 'Now'), iss: () => this.navGo({ tab: 'explore', path: 'station/iss' }, 'Now'), css: () => this.navGo({ tab: 'explore', path: 'station/tiangong' }, 'Now'), starlink: () => this.navGo({ tab: 'explore', path: 'mission/starlink' }, 'Now') },
      odMore: (() => { if (!tabOrbit) return null; const id = String(st.osel || ''); if (id.startsWith('L:')) { const L = launchById(id.slice(2)); if (L) return { label: 'Mission page', go: () => this.navGo({ tab: 'launches', launch: L.id }, 'In orbit') }; const A = anyLaunch(id.slice(2)), vp = A && exP.vehicle(A); return vp ? { label: 'About ' + (A.rocket || '').replace(/ Block \d+$/, ''), go: () => this.navGo({ tab: 'explore', path: vp }, 'In orbit') } : null; } const p = exP.stationByOsel(id); return p ? { label: 'About ' + exP.oselLabel(id), go: () => this.navGo({ tab: 'explore', path: p }, 'In orbit') } : null; })(),
      moreOpen: !!(st.more || st.moreClosing), moreExpanded: !!st.more, moreScrimOn: !!st.moreIn, moreBtnRef: n => { this.moreBtnEl = n; }, menuRef: n => { this.menuEl = n; }, toggleMore: e => this.toggleMore(e),
      themeRows, homeLabel: home2 ? 'Forget home location' : 'Set home location', homeSub: home2 ? 'Passes stop until you set it again' : 'For passes over you', homeAct: () => { this.closeMore(); if (home2) { setHome(null); this.say('Home forgotten. Passes are off until you set it again.'); } else this.homeFlow(); },
      menuInstall: canInstall() && !isInstalled(), menuInstallAct: () => { install(); this.closeMore(); },
      installOn: /[?&]install\b/.test(location.search) && canInstall() && !isInstalled(), doInstall: () => install(),
      slUp: 'Starlink · ' + (catalog() ? (catalog().counts.starlink || 0).toLocaleString('en') : '7,600+') + ' up',
      oq: st.oq || '', oqRows, oqNone: !!st.oq && !oqRows.length, oqOn: !!catalog(), oqPh: catalog() ? 'Search ' + catalog().n.toLocaleString('en') + ' satellites' : 'Loading satellites…', oqIn: e => this.setState({ oq: e.currentTarget.value }), oqKey: e => { if (e.key === 'Enter' && oqHits.length) this.pickCat(oqHits[0]); if (e.key === 'Escape') this.setState({ oq: '' }); },
      rootCls: (dark ? 'dk' : '') + (sky ? ' sky' : '') + (ambient ? ' ambient' : '') + (ambient && st.idle ? ' idle' : '') + (st.rpm ? ' rpm' : '') + (!this.motionOn() ? ' nomo' : '') + (this.lowFrost && this.lowFrost() ? ' lowp' : ''), idleCls: st.amb && st.idle ? 'idle' : '', poke: () => this.poke(), decoRef: n => { if (!n || n === this.decoEl) return; this.topoSig = ''; this.decoEl = n; }, rootRef: n => { this.rootEl = n; },
      ambientOn: st.amb, enterAmbient: () => this.enterAmb(), exitAmbient: () => this.exitAmb(),
      banner, ev, sel: !!selEv, heroLabel: sky ? 'ISS pass' : 'Next launch',
      sndHero: { id: ev.id, status, rem, t0: tms, live, sky, up, watched: String(ev.id).startsWith('ll:') && !!readWatch()[ev.id.slice(3)], next: heroIsNext, scrubWas: ev.scrubWas ?? null, scrubAt: ev.scrubAt ?? null },
      ...this.soundVals(), ...this.fbVals(), noteTop: !!(st.fb || st.fbClosing || st.about || st.aboutClosing || st.snd || st.sheet),   // a message over an open sheet goes to the top, clear of its handle, title and controls
      eyebrow: sky ? 'Sky mode · ISS' : (selEv ? 'Selected · ' : live ? 'Live · ' : 'Next · ') + ev.vehicle,
      statusWord: words[status], statusDetail: details[status], cutCls: cut,
      cells, prefix: sky ? (up ? 'up' : 'in') : prefix, cdLabel, cdRef: n => { this.cdEl = n; }, cdColor: status === 'hold' ? (dark ? '#f0b45a' : '#7a5200') : 'var(--ink)',
      subLine, tile, showDetails: !sky,
      primaryLabel: sky ? 'Done' : isWebcast ? 'Webcast' : w ? 'Watching · ' + nOn + ' alerts' : 'Add to watch list',
      primaryAct: () => { if (sky) return this.setState({ skyLeft: true, skyPreview: false }); if (isWebcast) { const L = String(ev.id).startsWith('ll:') && launchById(ev.id.slice(3)), v = L && (L.vids || [])[0]; return v ? open(v.url, '_blank', 'noopener') : this.say('No webcast link yet'); } if (!w) { const L = String(ev.id).startsWith('ll:') && launchById(ev.id.slice(3)); if (L) watchLaunch(L); else return this.say('Live data hasn\u2019t loaded yet'); } this.setState({ sheet: true }); },
      watchNote: isWebcast || sky ? '' : w ? 'In your calendar · alerts ' + leadL[st.lead] + ' before' : '', noteColor: dark ? '#8ff7bf' : '#157a47',
      onDetails: () => { if (String(ev.id).startsWith('ll:')) this.navGo({ tab: 'launches', launch: ev.id.slice(3) }, 'Now'); else this.navGo({ tab: 'launches' }, 'Now'); }, onSearch: () => this.openPal('all'),
      backToNext: () => this.setState({ sel: null }),
      fzRef: this.fzRef || (this.fzRef = n => { if (n === this.fzEl) return; this.fzEl = n; try { this.fzRO && this.fzRO.disconnect(); if (n) { this.fzRO = new ResizeObserver(es => { const h = Math.round(es[0].contentRect.height); if (Math.abs(h - (this.fzH || 0)) > 4) { this.fzH = h; this.forceUpdate(); } }); this.fzRO.observe(n); } } catch (e) {} }),
      gauge, upper, foldTop, foldNote, fuseHidden: 'false', fuseTop: sky ? 'Rises' : 'Liftoff', fuseTopLower: sky ? 'the moment it rises' : 'liftoff', sparkTop, fuseTag, marks,
      burnCls: green ? 'lit' : status === 'hold' ? 'amb' : 'pearl', lineRight: gauge ? 'var(--G)' : '20px', lineH: gauge ? '3px' : '4px', lineMt: gauge ? '-1.5px' : '-2px', lineBg, lineShadow,
      sparkBg: green ? 'radial-gradient(circle at 35% 30%,#d8ffe9,#3fe08a)' : status === 'hold' ? 'radial-gradient(circle at 35% 30%,#ffe7c2,#f0b45a)' : 'radial-gradient(circle at 35% 30%,#fff,#d9d3e6 55%,#b8a6e0)',
      sparkGlow: green ? 'rgba(63,224,138,.8)' : status === 'hold' ? 'rgba(240,180,90,.7)' : 'rgba(184,166,224,.7)',
      glowBg, hazeBg, glowCls: motion ? 'breath' : '',
      helpOpen: st.helpOpen && gauge && !ambient, toggleHelp: () => { const o = !st.helpOpen; this.setState({ helpOpen: o }); try { localStorage.setItem('apogee.fuseHelp', '1'); } catch (e) {} },
      sky, skyBead, skyBigRef: n => { if (!n || n === this.skyBigEl) return; this.skyBigEl = n; requestAnimationFrame(() => this.paintSky()); }, skyMiniRef: n => { if (!n || n === this.skyMiniEl) return; this.skyMiniEl = n; requestAnimationFrame(() => this.paintSky()); }, skyLabel: 'ISS pass: appears WNW about 10 degrees up, climbs to 64 degrees in the south-south-west, and is gone ESE five and a half minutes later', planetOp: sky ? 0 : 1, limbBg, fallbackOp: st.texOn ? 0 : 1, limbShadow: dark ? 'inset 0 1.5px 0 rgba(255,255,255,.16)' : 'inset 0 1.5px 0 #fff',
      limbRef: n => { if (!n || n === this.limbEl) return; this.limbSig = ''; this.limbO = null; this.limbEl = n; }, pinRef: n => { this.pinEl = n; }, padLblRef: n => { this.padLblEl = n; }, pinX, pinY, padLabelTop, padLabel, padR: this.sideW() + 'px',
      // launch day: a launch you watch takes over Now from 2 h before liftoff until an hour after (Hide for now puts Now back)
      ld: (() => { const w = readWatch(); return dayLaunches().filter(L => w[L.id] && launchDayOn(L) && st.ldOff !== L.id).sort((a, b) => Date.parse(a.net) - Date.parse(b.net))[0] || null; })(),
      ldOpen: () => { const w = readWatch(), L = dayLaunches().find(x => w[x.id] && launchDayOn(x)); this.navGo({ tab: 'launches', launch: L ? L.id : null }, 'Now'); },
      openPath: (id, from) => this.openPath(id, from),
      ldPath: () => { const w = readWatch(), L = dayLaunches().find(x => w[x.id] && launchDayOn(x)); if (L) this.openPath(L.id); },
      ldHide: () => { const w = readWatch(), L = dayLaunches().find(x => w[x.id] && launchDayOn(x)); if (L) this.setState({ ldOff: L.id }); },
      tabNow: !tabOrbit && !tabLaunches && !tabExplore, tabOrbit, tabLaunches, tabExplore, onDeep: this.onDeep || (this.onDeep = on => { if (!!this.state.deepHall !== !!on) this.setState({ deepHall: !!on }); }), sayFn: this.sayFn || (this.sayFn = t => this.say(t)), darkOn: !!this.props.dark, od: od || { facts: [], chips: [] }, rp, rpEpoch: st.rpEpoch || 0,
      splitAsk: st.splitAsk && !st.closeOn ? { home: (() => { const L = this.lpSel(); return L && L.l && L.l.boosters && L.l.boosters[0] && L.l.boosters[0].landing && /catch|\bol[mp]\b|tower|launch mount/i.test((L.l.boosters[0].landing.kindAbbr || '') + ' ' + (L.l.boosters[0].landing.whereAbbr || '') + ' ' + (L.l.boosters[0].landing.where || '')) ? 'back to the tower' : 'down to the sea'; })(),
        yes: this.splitYes || (this.splitYes = () => { const id = this.state.splitAsk; (this.splitAsked = this.splitAsked || {})[id] = true; this.setState({ splitAsk: null }); this.openClose({ split: true }); }),
        no: this.splitNo || (this.splitNo = () => { (this.splitAsked = this.splitAsked || {})[this.state.splitAsk] = true; this.setState({ splitAsk: null }); }) } : null, orows, oUtc: this.p2(new Date().getUTCHours()) + ':' + this.p2(new Date().getUTCMinutes()),
      gRef: n => { if (!n || n === this.gEl) return; this.gStop(); this.gEl = n; this.gStart(); }, ovRef: n => { if (n) this.ovEl = n; },
      gDown: e => { const v = this.gv; if (!v) return; if (e.pointerType === 'mouse' && (e.shiftKey || e.button === 2)) { e.preventDefault(); this.openClose({ grab: e }); return; } const P = this.gPts || (this.gPts = new Map()); const [x, y] = this.gPt(e); P.set(e.pointerId, { x, y }); v.touch = performance.now(); v.fly = v.hold = false; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (x2) {} if (st.follow || !st.gTouched) this.setState({ follow: false, gTouched: true });
        if (P.size >= 2) { const [a, b] = [...P.values()], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2; v.drag = null; v.pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, z0: v.zoom || 1, p: this.gUnproj(mx, my), moved: false }; }
        else v.drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, touch: e.pointerType === 'touch', p: e.pointerType === 'touch' ? null : this.gUnproj(x, y) };
        this.gKick(); },
      gMove: e => { const v = this.gv; if (!v) return; const P = this.gPts; if (P && P.has(e.pointerId)) { const [x, y] = this.gPt(e); P.set(e.pointerId, { x, y }); }
        if (v.pinch && P && P.size >= 2) { const [a, b] = [...P.values()], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, z = Math.max(1, Math.min(6, v.pinch.z0 * Math.hypot(a.x - b.x, a.y - b.y) / v.pinch.d0)); v.zoom = v.zt = z; v.pinch.moved = true;
          if (this.gBase && this.gC) { this.gR = this.gBase * z; if (v.pinch.p) this.gAim(v.pinch.p, mx, my, this.gR, this.gC[0], this.gC[1]); } v.touch = performance.now(); this.gKick(); return; }
        if (!v.drag) return; const R0 = this.gR || 150, dx = e.clientX - v.drag.x, dy = e.clientY - v.drag.y; v.drag.x = e.clientX; v.drag.y = e.clientY;
        // the grabbed point stays under the cursor; off the planet, or with one finger, it turns by the distance moved
        let held = false; if (v.drag.p && this.gC) { const [x, y] = this.gPt(e); held = this.gAim(v.drag.p, x, y, R0, this.gC[0], this.gC[1]); }
        if (!held) { v.lon -= dx / R0 * 57.3; if (!v.drag.touch) v.lat = Math.max(-80, Math.min(80, v.lat + dy / R0 * 57.3)); }
        v.touch = performance.now(); this.gKick(); },
      gUp: e => { const v = this.gv; if (!v) return; const P = this.gPts; if (P) P.delete(e && e.pointerId); if (v.pinch) { if (!P || P.size < 2) v.pinch = null; v.drag = null; v.touch = performance.now(); return; } const d = v.drag; v.drag = null; v.touch = performance.now();
        // a tap: the nearest craft, or, if there is none near, clear the choice
        if (d && e && e.type === 'pointerup' && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 6 && !this.pickAt(e)) this.deselect(); this.gKick(); },
      gWheel: e => { const v = this.gv; if (!v) return; const sc = this.bodyEl, pageScrolls = sc && sc.scrollHeight > sc.clientHeight + 4;
        // Ctrl + scroll (and a trackpad pinch) zooms toward the cursor; plain scroll does too when the page itself cannot scroll
        if (e.ctrlKey || e.metaKey || !pageScrolls) { e.preventDefault(); const [x, y] = this.gPt(e), k = e.deltaMode === 1 ? .06 : e.deltaMode === 2 ? 1 : .0025; this.gZoomTo((v.zt || 1) * Math.exp(-e.deltaY * k), x, y); }
        else if (!this.state.zHint) { this.setState({ zHint: true }); clearTimeout(this.zhT); this.zhT = setTimeout(() => this.setState({ zHint: false }), 1600); } },
      zoomIn: () => { const v = this.gv; if (v) this.gZoomTo((v.zt || 1) * 1.6); }, zoomOut: () => { const v = this.gv; if (v) this.gZoomTo((v.zt || 1) / 1.6); },
      zoomInOff: 'false', zoomOutOff: 'false',   // neither stops at the flat globe: in carries on down to the ground, out to the Moon and the planets
      gmats: (() => { const cur = st.gmode || (dark ? 'graphite' : 'ixora'), gG = this.gGL, dayOk = !gG || (gG.has && gG.has.day); return [['ixora', 'IXORA', 'Raised matte, engraved height lines'], ['earth', 'Earth', 'The real surface by day, city lights by night'], ['graphite', 'Graphite', 'Dark matte, lit edges']].map(([k, label, title], i) => ({ k, i, label, title: label + ' · ' + title, on: cur === k ? 'true' : 'false', ti: st.gmenu ? '0' : '-1', cls: (cur === k ? 'on' : '') + (k === 'earth' && cur === 'earth' && !dayOk ? ' wait' : ''), pre: () => { if (k === 'earth' && this.gGL) this.gAux(this.gGL, 'day'); }, pick: () => { if (this.gv) this.gv.touch = performance.now(); if (this.gGL && k === 'earth') this.gAux(this.gGL, 'day'); this.setState({ gmode: k, gmenu: false }); try { localStorage.setItem('apogee.globe', k); } catch (e) {} } })); })(),
      gmenuCls: st.gmenu ? 'open' : '', gmenuOpen: st.gmenu ? 'true' : 'false', gmCurK: (st.gmode || (dark ? 'graphite' : 'ixora')) + (((st.gmode || '') === 'earth' && this.gGL && !(this.gGL.has && this.gGL.has.day)) ? ' wait' : ''),
      gmKeyLabel: 'Globe material: ' + ({ ixora: 'IXORA', earth: 'Earth', graphite: 'Graphite' }[st.gmode || (dark ? 'graphite' : 'ixora')]) + (st.gmenu ? ' · close' : ' · change'),
      toggleGmenu: () => { this.setState({ gmenu: !st.gmenu }); if (!st.gmenu && this.gGL) this.gAux(this.gGL, 'day'); },
      gHint: this.gLost ? 'The graphics reset. Redrawing the globe\u2026' : this.gNoGL ? 'This browser can\u2019t run WebGL 2: the planet and named craft are drawn, the satellite swarm isn\u2019t' : st.zHint ? (/Mac|iPhone|iPad/.test(navigator.platform || '') ? 'Hold ⌘ and scroll to zoom' : 'Hold Ctrl and scroll to zoom') : st.gTouched ? '' : 'Drag to turn · Ctrl + scroll or pinch to zoom · tap space to clear',
      followOn: st.follow ? 'true' : 'false', followCls: st.follow ? 'on' : '', followLabel: this.isStarlinkSel() ? 'Fly to this Starlink' : String(st.osel).startsWith('L:') ? ((this.lpSel() || {}).P && this.lpSel().P.starship ? 'Fly to Starship and Super Heavy' : st.follow ? 'Stop following' : 'Follow the rocket') : st.osel === 'stl' || st.osel === 'none' || String(st.osel).startsWith('g:') ? 'Pick a craft to follow it' : st.follow ? 'Stop following' : 'Follow ' + ({ iss: 'the ISS', css: 'Tiangong', hst: 'Hubble' }[st.osel] || ''),
      toggleFollow: () => { if (st.osel === 'stl' || st.osel === 'none' || String(st.osel).startsWith('g:')) return; if (this.isStarlinkSel()) { this.openClose({ sat: true }); return; } { const L = this.lpSel(); if (L && L.P && L.P.starship) { this.openClose({ ship: true }); return; } } this.setState({ follow: !st.follow }); if (this.gv) { this.gv.fly = false; this.gv.touch = performance.now(); } },
      rows, nslice, nsRef: n => { this.nsEl = n; }, week, watchRows, watchEmpty: !watchRows.length, orbRef: n => { if (!n || n === this.orbEl) return; this.orbSig = ''; this.orbEl = n; }, passTime: (LP && new Date(LP.rise).toDateString() !== new Date().toDateString() && new Date(LP.rise).getHours() >= 6 ? new Date(LP.rise).toLocaleDateString('en', { weekday: 'short' }) + ' ' : '') + this.p2(pt.getHours()) + ':' + this.p2(pt.getMinutes()),
      freshLL: this.ageOf(launchesAt(), 90, launchesSrc()), freshCat: (() => { const c = catalog(); return c ? this.ageOf(c.at, 6 * 60, c.src) : { t: 'orbits not loaded', stale: 'true' }; })(),
      passNeedHome: sc === 'Live' && !home, passNone: sc === 'Live' && !!home && !LP, askHome: () => this.homeFlow(),
      passHead: 'Over home \u00b7 ' + passDay,   // short enough to leave room for the key beside it
      passLine: Math.max(1, Math.round(pDur / 60)) + ' min · from ' + Lb.r + ', up to ' + Lb.he + '° in the ' + Lb.h + ', gone ' + Lb.g,
      issLine: (() => { const S = station('iss'); return S ? (S.crew ?? '?') + ' aboard · ' + dockedLine(S) : 'Crew list not loaded'; })(),
      issCrew: crewLine('iss'), cssCrew: crewLine('css'),
      flown: recentLaunches().filter(l => ['Success', 'Failure', 'Partial Failure'].includes(l.status)).sort((a, b) => Date.parse(b.net) - Date.parse(a.net)).slice(0, 4).map(l => { const h = Math.max(1, Math.round((st.now - Date.parse(l.net)) / 36e5)), rk = String(l.rocket || '').replace(/\s+Block\s*\d+$/i, '');
        return { name: /unknown|tbd/i.test(l.mission || '') ? rk : /starship/i.test(l.rocket || '') ? eventTitle(l) : l.mission || l.name, vehicle: rk, rocket: l.rocket, metres: l.rocketStats && l.rocketStats.height, across: l.rocketStats && l.rocketStats.diameter, cut: l.status === 'Success' ? 'lit' : l.status === 'Failure' ? 'rose' : 'amb', out: l.status === 'Success' ? 'Success' : l.status === 'Failure' ? 'Failed' : 'Partly failed', ago: h < 48 ? h + ' h ago' : Math.round(h / 24) + ' days ago', pick: () => this.navGo({ tab: 'launches', launch: l.id }, 'Now') }; }),
      cssLine: (() => { const S = station('css'); return S ? (S.crew ?? '?') + ' aboard · ' + dockedLine(S) : 'Crew list not loaded'; })(), passAlert: st.passAlert ? 'true' : 'false', togglePass: () => this.setState({ passAlert: !st.passAlert }), previewSky: () => this.setState({ skyPreview: true, skyLeft: false, skyStart: Date.now(), sel: null }),
      tabs, note: st.note, swPass: this.swH('pass'), leadChips, beadStyle, leadLand: (bdur * .8).toFixed(2) + 's',
      bodyRef: n => { this.bodyEl = n; }, sideRef: n => { if (!n || n === this.sideEl) return; if (this.sideEl) this.sideEl.removeEventListener('scroll', this.onScroll); this.sideEl = n; n.addEventListener('scroll', this.onScroll, { passive: true }); this.lastSc = null; }, barRef: n => { this.barEl = n; }, barShow: this.barCan ? 'block' : 'none', barNow: st.barNow,
      bEnter: () => { this.barHover = true; }, bLeave: () => { this.barHover = false; }, bDown: e => { if (!this.thumb || !this.barEl) return; const b = this.barEl.parentElement.getBoundingClientRect(), y = e.clientY - b.top; this.barDrag = true; this.grab = y >= this.thumb[0] && y <= this.thumb[1] ? y - this.thumb[0] : (this.thumb[1] - this.thumb[0]) / 2; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (x) {} this.barTo(e.clientY, this.grab); }, bMove: e => { if (this.barDrag) this.barTo(e.clientY, this.grab); }, bUp: () => { this.barDrag = false; },
      onMove: e => { this.poke(); this.kick(); if (e.pointerType === 'touch' || !this.rootEl) return; this.inside = true; this.placed = null; this.lastPointer = performance.now(); this.T = this.rel(e); }, onLeave: () => { this.inside = false; this.lastPointer = performance.now(); this.kick(); }, onDown: e => { this.poke(); this.kick(); if (this.state.gmenu && !(e.target && e.target.closest && e.target.closest('.omenu'))) this.setState({ gmenu: false }); if (e.pointerType === 'touch' && this.rootEl) { this.placed = this.rel(e); this.lastPointer = performance.now(); } },
      sheetOpen: st.sheet && !sky, closeSheet: () => this.setState({ sheet: false }), alertRows,
      unwatch: () => { if (String(ev.id).startsWith('ll:')) unwatchLaunch(ev.id.slice(3)); this.setState({ sheet: false }); },
      subLabel: 'Calendar…', subscribe: () => { const id = String(ev.id).startsWith('ll:') ? ev.id.slice(3) : null; if (id) { try { sessionStorage.setItem('apogee.openCal', id); } catch (e) {} } this.setState({ sheet: false }); this.navGo({ tab: 'launches', launch: id }, 'Now'); },
      notifDesc: perm === 'granted' ? 'Allowed. Alerts show while Apogee is open.' : perm === 'denied' ? 'Blocked in this browser’s settings.' : perm === 'unsupported' ? 'Not supported here; the calendar covers it.' : 'Alerts while Apogee is open in a tab.',
      notifLabel: perm === 'granted' ? 'Allowed' : 'Allow', allowNotif: async () => { try { const p = await Notification.requestPermission(); if (p === 'granted') localStorage.setItem('apogee.notify', '1'); } catch (e) {} this.forceUpdate(); }
    };
  },
};
