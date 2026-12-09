import { render, h } from 'preact';
import { Main } from './Main.js';
import { DEFAULTS, OPTIONS } from './proto/logic.js';
import { loadCatalog } from './sky/catalog';
import { loadLaunches } from './sky/launches';
import { loadStations } from './sky/stations';
import { startUpdates } from './app-update';

type Props = Record<string, unknown>;

// Props come from the prototype's defaults, the system (dark mode, reduced motion) and the address bar.
function readProps(): Props {
  const p: Props = { ...DEFAULTS };
  p.scenario = 'Live';
  p.dark = matchMedia('(prefers-color-scheme: dark)').matches;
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
  return p;
}

loadCatalog();
loadLaunches();
loadStations();
startUpdates();
const root = document.getElementById('app')!;
const draw = () => render(h(Main as any, readProps()), root);
draw();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', draw);
addEventListener('hashchange', draw);
