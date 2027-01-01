import { render, h, Component } from 'preact';
import { Main } from './Main.js';
import { DEFAULTS, OPTIONS } from './proto/logic.js';
import { needCatalog } from './sky/catalog';
import { loadLaunches } from './sky/launches';
import { loadStations } from './sky/stations';
import { startUpdates } from './app-update';
import { isDark, onTheme } from './theme';
import { installSound } from './sound/engine';
import { installReports, reportBug, setBuild } from './report';
import { appBuild } from './app-update';
import { opened } from './boot/opened.js';
import { guardBook } from './keep/copy';
import { watchNights } from './keep/nights';

type Props = Record<string, unknown>;

// Props come from the prototype's defaults, the system (dark mode, reduced motion) and the address bar.
function readProps(): Props {
  const p: Props = { ...DEFAULTS };
  p.scenario = 'Live';
  p.dark = isDark();
  p.motion = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const q = new URLSearchParams(location.search);
  for (const [k, v] of q) {
    if (!(k in DEFAULTS)) continue;
    const def = (DEFAULTS as Props)[k];
    if (typeof def === 'boolean') p[k] = v === '1' || v === 'true';
    else {
      const opts = (OPTIONS as Record<string, string[]>)[k];
      const hit = opts?.find(o => o.toLowerCase().startsWith(v.toLowerCase()));
      p[k] = hit ?? v;
    }
  }
  if (location.hash === '#orbit') p.tab = 'In orbit';
  if (location.hash.startsWith('#launch')) p.tab = 'Launches';
  if (location.hash.startsWith('#explore')) p.tab = 'Explore';
  return p;
}

/** settles when the first launch data has arrived, or couldn't */
export const ready = Promise.allSettled([loadLaunches(), loadStations()]);
// every satellite's orbit (about 1 MB) is only needed for the globe, search, passes and Explore's constellation pages:
// fetch it at once on In orbit, once Now has painted on Now, and wait until needed on Launches and Explore
const initialTab = readProps().tab;
if (initialTab === 'In orbit' || location.hash.startsWith('#orbit')) needCatalog();
else if (initialTab === 'Now') opened.then(() => (window.requestIdleCallback || ((f: () => void) => setTimeout(f, 1200)))(() => needCatalog(), { timeout: 2500 }));
startUpdates();
installSound();
installReports();
guardBook(); watchNights();   // what the person keeps, and the nights they were there: on this device only
appBuild(); setTimeout(() => setBuild((appBuild() || '').split(' ')[0]), 3000);   // ask for the build id now; take it once version.json has answered

// If a page ever throws while drawing, say so and offer a reload, instead of leaving a blank screen
class Boundary extends Component<Props, { err: string | null }> {
  state = { err: null as string | null };
  componentDidCatch(e: unknown) { console.error('Apogee:', e); reportBug(e, 'render'); this.setState({ err: e instanceof Error ? e.message : String(e) }); }
  render() {
    if (!this.state.err) return h(Main as any, this.props);
    return h('div', { role: 'alert', class: 'apfail' },
      h('b', null, 'Something went wrong drawing this page.'),
      h('span', null, 'Your watch list and settings are safe on this device.'),
      h('button', { class: 'raised key', onClick: () => location.reload() }, 'Reload Apogee'));
  }
}

const root = document.getElementById('app')!;
const draw = () => render(h(Boundary as any, readProps()), root);
draw();
onTheme(draw);
addEventListener('hashchange', draw);
