// Constants shared by Logic and the modules mixed into it.
import { allLaunches, recentLaunches } from '../sky/launches';

export const dayLaunches = () => { const up = allLaunches(), ids = new Set(up.map(l => l.id)); return [...up, ...recentLaunches().filter(l => !ids.has(l.id))]; };
export const TAB_OF_PROP = t => { t = String(t || ''); return t.startsWith('In orbit') ? 'orbit' : t.startsWith('Launches') ? 'launches' : t.startsWith('Explore') ? 'explore' : 'now'; };
export const ROOT_HASH = { now: '', launches: '#launches', orbit: '#orbit', explore: '#explore' };
export const SCROLLERS = ['.body', '.side .sidein', '.lmain', '.lside', '.xwrap'];
export const DEFAULTS = {
  "scenario": "ISS pass in 4 min (Sky mode)",
  "fuse": "01 Fuse",
  "dark": false,
  "motion": true,
  "ambient": false,
  "tab": "Now",
  "grain": "01 Lit glass",
  "chart": "01 Horizon"
};
export const OPTIONS = {
  "scenario": [
    "Live",
    "Days out (NET)",
    "Hours out (confirmed)",
    "Moved (2 h later)",
    "Final hour (GO)",
    "Hold",
    "Liftoff (T+)",
    "Scrub",
    "ISS pass in 4 min (Sky mode)",
    "Offline"
  ],
  "fuse": [
    "01 Fuse",
    "02 Line only"
  ],
  "tab": [
    "Now",
    "In orbit"
  ],
  "grain": [
    "01 Lit glass",
    "02 Charged glass"
  ],
  "chart": [
    "01 Horizon",
    "02 Dome",
    "03 Look"
  ]
};
