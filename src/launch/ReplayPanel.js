// The replay panel (Replay mode: R1's drum, the rest from R3 "Instrument stack"). While a flight is replayed, the
// side panel slides away and this frosted panel takes the right of the globe: the mission time, the upright drum,
// then a card per stage — the busy one open, with the attitude ball, readings and engine map; the other folded to a
// line — and the tower catch when there is one. Numbers come from telemetry.js and are estimates from the flight
// plan, which the panel says.
import { Component } from 'preact';
import { html } from '../proto/html.js';
import { VDrum } from './VDrum.js';
import { SPEEDS, phasesOf } from './LaunchDay.js';
import { telemetry } from './telemetry.js';

const p2 = n => String(n).padStart(2, '0');
const clock = s => { const a = Math.abs(Math.round(s)), h = Math.floor(a / 3600), m = Math.floor(a % 3600 / 60), x = a % 60; return `T${s < 0 ? '−' : '+'}${p2(h)}:${p2(m)}:${p2(x)}`; };
const short = s => { const a = Math.abs(Math.round(s)), m = Math.floor(a / 60), x = a % 60; return `T${s < 0 ? '−' : '+'}${m}:${p2(x)}`; };
const grp = n => Math.round(n).toLocaleString('en').replace(/,/g, ' ');
const km = h => h < 1 ? [grp(h * 1000), 'm'] : h < 100 ? [h.toFixed(1), 'km'] : [grp(h), 'km'];

/** the attitude ball: the flight's vertical plane seen side on, sky above the horizon, the stage drawn at its angle
 *  from upright (positive leans downrange). The angle is unwrapped so a flip turns the short way round. */
class Gyro extends Component {
  render() {
    const { att = 0, dark, size = 104, label } = this.props;
    let a = att; if (this.a != null) { let d = a - this.a; d -= 360 * Math.round(d / 360); a = this.a + d; } this.a = a;
    const pitch = Math.round(90 - Math.abs(((att + 540) % 360) - 180)), id = 'gy' + (this.uid || (this.uid = Math.random().toString(36).slice(2, 7)));
    const ink = dark ? '236,232,223' : '29,32,33', green = dark ? '#8ff7bf' : '#157a47';
    const dir = Math.abs(att) < 4 ? 'upright' : Math.abs(att) > 176 ? 'nose down' : att > 0 ? 'leaning downrange' : 'leaning uprange';
    return html`<svg class="rpgyro" width=${size} height=${size} viewBox="0 0 60 60" role="img" aria-label=${`${label || 'Attitude'}: ${dir}, ${Math.abs(pitch)} degrees ${pitch >= 0 ? 'above' : 'below'} the horizon`}>
      <defs><radialGradient id=${id} cx=".36" cy=".3" r=".9"><stop offset="0" stop-color=${dark ? '#4a5053' : '#ffffff'} /><stop offset="1" stop-color=${dark ? '#141617' : '#cfcdc6'} /></radialGradient>
      <clipPath id=${id + 'c'}><circle cx="30" cy="30" r="26.5" /></clipPath></defs>
      <circle cx="30" cy="30" r="27" fill=${`url(#${id})`} stroke=${`rgba(${ink},.25)`} />
      <g clip-path=${`url(#${id}c)`}>
        <rect x="0" y="30" width="60" height="30" fill=${dark ? 'rgba(143,120,90,.16)' : 'rgba(150,120,80,.12)'} />
        <ellipse cx="30" cy="30" rx="27" ry="6.5" fill="none" stroke=${green} stroke-width="1.1" />
        <ellipse cx="30" cy="30" rx="10" ry="27" fill="none" stroke=${`rgba(${ink},.22)`} />
        <ellipse cx="30" cy="30" rx="20" ry="27" fill="none" stroke=${`rgba(${ink},.12)`} />
        <ellipse cx="30" cy="16" rx="23.4" ry="5.6" fill="none" stroke=${`rgba(${ink},.12)`} />
        <ellipse cx="30" cy="44" rx="23.4" ry="5.6" fill="none" stroke=${`rgba(${ink},.12)`} />
      </g>
      <path d="M30 4.5v3" stroke=${`rgba(${ink},.5)`} stroke-width="1" />
      <path d="M53 30h3.5l-1.6-1.4M56.5 30l-1.6 1.4" stroke=${`rgba(${ink},.45)`} stroke-width=".8" fill="none" />
      <g class="rpgv" style=${`transform:rotate(${a.toFixed(1)}deg)`}>
        <path d="M30 11.5c1.6 1.7 2.6 4.3 2.6 7.6V45h-5.2V19.1c0-3.3 1-5.9 2.6-7.6Z" fill=${dark ? '#ece8df' : '#2b2e30'} />
        <path d="M27.4 41.5l-2.2 3.5h2.2M32.6 41.5l2.2 3.5h-2.2" fill=${dark ? '#ece8df' : '#2b2e30'} />
        <path d="M27.4 45h5.2l-.6 2h-4z" fill=${green} opacity=".85" />
      </g>
      <text x="30" y="58.6" text-anchor="middle" font-family="Red Hat Mono" font-size="3.6" letter-spacing=".3" fill=${`rgba(${ink},.6)`}>PITCH ${pitch}°</text>
    </svg>`;
  }
}

/** the stage's engines from below, ring by ring, the burning ones lit */
function Engines({ eng, lit, dark, size = 46, label }) {
  const maxR = Math.max(...eng.rings.map(r => r.r + r.exit)), k = 25 / maxR, ink = dark ? '236,232,223' : '29,32,33', n = lit.reduce((a, r) => a + r.filter(Boolean).length, 0), tot = eng.rings.reduce((a, r) => a + r.n, 0);
  return html`<svg class="rpeng" width=${size} height=${size} viewBox="-30 -30 60 60" role="img" aria-label=${`${label || 'Engines'}: ${n} of ${tot} burning`}>
    <circle r="29" fill=${dark ? '#121415' : '#2b2e30'} />
    ${eng.rings.map((r, ri) => Array.from({ length: r.n }, (_, i) => { const an = (r.a || 0) + i * 2 * Math.PI / r.n, on = lit[ri] && lit[ri][i]; return html`<circle cx=${(Math.cos(an) * r.r * k).toFixed(2)} cy=${(Math.sin(an) * r.r * k).toFixed(2)} r=${Math.max(1.4, r.exit * k * .86).toFixed(2)} fill=${on ? '#3fe08a' : 'none'} stroke=${on ? '#8ff7bf' : 'rgba(236,232,223,.28)'} stroke-width=${on ? .6 : .8} />`; }))}
  </svg>`;
}

const Read = (k, v, u) => html`<div class="rpr"><div class="mono">${k}</div><div class="rpv">${v}<span>${u}</span></div></div>`;

function status(which, S, T, t, end) {
  if (which === 'booster') { if (T.cat && T.cat.caught) return ['Caught', 'lit']; if (T.booster && T.booster.landed) return ['Landed', 'lit']; if (t < -3.2) return ['On the pad', '']; return S.n > 0 ? ['Burning', 'lit'] : ['Coasting', '']; }
  if (t >= end - 1) return ['Flight over', '']; if (T.stacked) return [t < -3.2 ? 'On the pad' : 'On Super Heavy', '']; return S.n > 0 ? ['Burning', 'lit'] : ['Coasting', ''];
}

function Card({ which, S, T, t, end, dark, open, onPick }) {
  const [st, sc] = status(which, S, T, t, end), [hv, hu] = km(S.alt), name = S.name + (S.serial ? ' · ' + S.serial : ''), tot = S.eng.rings.reduce((a, r) => a + r.n, 0);
  if (!open) return html`<button class="rpcard rpfold" onClick=${onPick} aria-label=${`Show ${S.name}`}><span class="mono">${name}</span><span class="rpfv mono">${grp(S.speed)} km/h · ${hv} ${hu}</span><svg width="16" height="16" aria-hidden="true"><use href="#ic-chev"></use></svg></button>`;
  const climb = S.climb, cl = Math.abs(climb) < .5 ? '0' : (climb > 0 ? '+' : '−') + grp(Math.abs(climb));
  return html`<section class="rpcard on" aria-label=${S.name}>
    <div class="rpch"><span class="mono">${name}</span><span class="mono rpst ${sc}">${sc ? html`<i></i>` : null}${st}</span></div>
    <div class="rpcb"><${Gyro} att=${S.att} dark=${dark} label=${S.name + ' attitude'} />
      <div class="rpgrid">${Read('Speed', grp(S.speed), ' km/h')}${Read('Altitude', hv, ' ' + hu)}${Read(climb < -.5 ? 'Descent' : 'Climb', cl, ' m/s')}${Read('Propellant', Math.round(S.prop * 100), ' %')}</div></div>
    <div class="rpengs"><${Engines} eng=${S.eng} lit=${S.lit} dark=${dark} label=${S.name + ' engines'} /><span>${S.n ? html`<b>${S.n}</b> of ${tot} engines burning` : `${tot} engines · none burning`}</span></div>
  </section>`;
}

/** the catch, as the stage's own card: the tower from above, the arms closing, the booster on the mount's axis */
function Catch({ c, dark }) {
  const ink = dark ? '236,232,223' : '29,32,33', green = dark ? '#8ff7bf' : '#157a47', sc = 1.1, cx = 78, cy = 44;
  const bx = cx + Math.max(-34, Math.min(34, c.off[1] * sc)), by = cy + Math.max(-34, Math.min(34, c.off[0] * sc)), arm = sg => { const a = sg * .55 * c.open, hx = cx - 33 * sc + 2, hy = cy + sg * 7, L = 44 * sc; return `M${hx} ${hy}L${(hx + Math.cos(a) * L).toFixed(1)} ${(hy + Math.sin(a) * L).toFixed(1)}`; };
  const steps = [['Burn', c.burn], ['Over the arms', c.over < 60 || c.caught], ['Caught', c.caught]];
  return html`<section class="rpcard rpcatch" aria-label="The catch">
    <div class="rpch"><span class="mono">Catch · chopsticks</span><span class="mono rpst ${c.caught ? 'lit' : ''}">${c.caught ? html`<i></i>Caught` : 'in ' + Math.max(0, Math.round(c.t - (c.tNow || 0))) + ' s'}</span></div>
    <div class="rpcb">
      <svg width="132" height="88" viewBox="0 0 132 88" role="img" aria-label=${`Chopsticks seen from above, ${Math.round((1 - c.open) * 100)} percent shut; the booster ${Math.round(c.dH)} metres off the mount's axis`}>
        <rect x=${cx - 33 * sc - 10} y=${cy - 11} width="12" height="22" rx="2" fill=${`rgba(${ink},.55)`} />
        <circle cx=${cx} cy=${cy} r=${4.5 * sc + 6} fill="none" stroke=${`rgba(${ink},.35)`} stroke-dasharray="2 3" />
        <path d=${arm(-1) + arm(1)} stroke=${c.caught ? green : `rgba(${ink},.85)`} stroke-width="3.2" stroke-linecap="round" />
        <circle cx=${bx.toFixed(1)} cy=${by.toFixed(1)} r=${4.5 * sc + 4} fill=${dark ? '#ece8df' : '#ffffff'} stroke=${green} stroke-width="1.6" />
      </svg>
      <div class="rpgrid one">${Read('Above the arms', c.caught ? 0 : grp(c.over), ' m')}${Read('Off axis', grp(c.dH), ' m')}${Read('Arms', Math.round((1 - c.open) * 100), ' % shut')}</div>
    </div>
    <ol class="rpsteps">${steps.map(([k, on]) => html`<li class=${on ? 'on' : ''}><i></i>${k}</li>`)}</ol>
  </section>`;
}

export class ReplayPanel extends Component {
  constructor(p) { super(p); this.state = { t: p.start ?? 0, playing: false, sp: SPEEDS[0], pick: null, auto: null }; this.last = 0; }
  componentWillUnmount() { cancelAnimationFrame(this.rf); }
  // the drum hands itself over through `api` (Preact 11 passes `ref` on as a prop, so a ref never reached it and Play and speed did nothing)
  drumRef = d => { this.drum = d; if (d && SPEEDS[d.state.sp] !== this.state.sp) this.setState({ sp: SPEEDS[d.state.sp] }); };   // show the speed the drum really plays at
  onTime = s => {
    this.t = s; this.props.onTime && this.props.onTime(s);
    const now = performance.now();
    if (now - this.last > 80 || !this.state.playing) { this.last = now; this.setState({ t: s }); }
    else if (!this.rf) this.rf = requestAnimationFrame(() => { this.rf = 0; this.last = performance.now(); this.setState({ t: this.t }); });
  };
  render() {
    const { L, dark, onExit, start } = this.props, l = L.l, P = L.P, t = this.state.t, T = telemetry(L, t), ev = l.timeline || [];
    const auto = T ? T.active : 'ship'; if (auto !== this.state.auto) { this.state.auto = auto; this.state.pick = null; }
    const open = this.state.pick || auto, now = ev.find(e => Math.abs(e[0] - t) < 2.5), nx = ev.find(e => e[0] > t + .5);
    const [A, B] = [Math.min(ev.length ? ev[0][0] : -900, -600), Math.max(ev.length ? ev[ev.length - 1][0] : 600, 600)];
    const ph = phasesOf(ev, A, B, !!P.starship).find(p => t >= p[0] && t < p[1]);
    const stages = T ? [['booster', T.booster], ['ship', T.ship]].filter(([, S]) => S) : [];
    const lost = T && !T.booster && T.tSep != null && t > T.tSep ? html`<div class="rpcard rpfold quiet"><span class="mono">${P.starship ? 'Super Heavy' : 'First stage'}</span><span class="rpfv mono">not followed after separation</span></div>` : null;
    if (T && T.cat) T.cat.tNow = t;
    const card = ([w, S]) => html`<${Card} key=${w} which=${w} S=${S} T=${T} t=${t} end=${P.tEnd} dark=${dark} open=${w === open} onPick=${() => this.setState({ pick: w })} />`;
    return html`<aside class="rpanel" aria-label=${'Replay of ' + (l.mission || l.rocket)}>
      <div class="rphead">
        <div class="rpttl"><div class="mono">Replay · ${(l.rocket || '').replace(/ Block \d+$/, '')}</div><div class="rpname">${l.mission || l.name || l.rocket}</div></div>
        <button class="rpk raised" data-lit="1" aria-label="End the replay" title="End the replay (Esc)" onClick=${onExit}><svg width="18" height="18" aria-hidden="true"><use href="#ic-close"></use></svg></button>
      </div>
      <div class="rpclockrow">
        <div style="min-width:0"><div class="rpclock">${clock(t)}</div>
          <div class="mono rpnow ${now ? 'on' : ''}">${now ? now[1] : ph ? ph[2].toLowerCase() : 'flight complete'}${nx ? html`<span> · next ${nx[1]} ${short(nx[0])}</span>` : null}</div></div>
        <div class="rpctl">
          <button class="rpk raised ${this.state.playing ? 'zon' : ''}" data-lit="1" aria-pressed=${this.state.playing ? 'true' : 'false'} aria-label=${this.state.playing ? 'Pause' : 'Play'} onClick=${() => this.drum && this.drum.play()}><svg width="18" height="18" aria-hidden="true"><use href=${this.state.playing ? '#ic-pause' : '#ic-play'}></use></svg></button>
          <button class="rpk rpsp raised mono" data-lit="1" aria-label=${'Replay speed: ' + this.state.sp + ' times'} onClick=${() => this.drum && this.drum.speed()}>${this.state.sp}×</button>
        </div>
      </div>
      <div class="rpdrum"><${VDrum} api=${this.drumRef} l=${l} dark=${dark} preview=${true} replay=${true} start=${start} autoplay=${true} onTime=${this.onTime} onPlay=${on => this.setState({ playing: on })} onSpeed=${sp => this.setState({ sp })} /></div>
      <div class="rpcards">
        ${stages.filter(([w]) => w === open).map(card)}
        ${T && T.cat ? html`<${Catch} c=${T.cat} dark=${dark} />` : null}
        ${stages.filter(([w]) => w !== open).map(card)}
        ${lost}
      </div>
      <div class="mono rpsrc">Estimated from the published flight plan, not live telemetry</div>
    </aside>`;
  }
}
