// One way to move around Apogee, from anywhere: a tab, a launch, an Explore page, a craft on the globe.
// The app shell (Logic) registers the handler; every page calls go(). The shell remembers where a jump came from,
// so the header can offer a way back ("‹ NROL-53").
//
// Routes live in the address bar so links can be shared and the browser's Back button works:
//   #now · #launches (the ring) · #launches/list · #launch/<id> · #orbit · #explore · #explore/hall/<hall>/<thing> · #explore/<shelf> · #explore/<kind>/<id>

let handler = null;
const routeFns = new Set();

/** The shell registers the one handler that switches tabs. */
export function setNavHandler(fn) { handler = fn; }

/**
 * Go somewhere.
 * @param {{tab?: string, launch?: string, path?: string, osel?: string, cat?: number}} to
 *   tab: 'now' | 'launches' | 'orbit' | 'explore'; launch: a launch id; path: an Explore path ('vehicle/falcon-9');
 *   osel: a craft on the globe ('iss', 'css', 'hst', 'L:<launch id>', 'stl'); cat: a catalogue index on the globe
 * @param {string} [from] what to call the place you came from, for the way back
 */
export function go(to, from) { if (handler) handler(to, from); }

/** Explore path → URL hash */
export const explorePath = p => '#explore' + (p ? '/' + p : '');

/** The tab a hash belongs to, or null when the hash says nothing. */
export function tabFromHash(h = location.hash) {
  if (/^#launch/.test(h)) return 'launches';
  if (/^#orbit/.test(h)) return 'orbit';
  if (/^#explore/.test(h)) return 'explore';
  if (/^#now/.test(h)) return 'now';
  return null;
}

/** Explore listens here for route changes made without a hashchange (pushState). */
export function onRoute(fn) { routeFns.add(fn); return () => routeFns.delete(fn); }
export function emitRoute() { routeFns.forEach(f => f()); }

/** Set the hash without a page jump: push to make Back return here, replace to stay in place. */
export function setHash(h, push) {
  try { if (location.hash === h) return; if (push) history.pushState(null, '', h); else history.replaceState(null, '', h || location.pathname + location.search); } catch (e) { /* fine */ }
}

// the palette is opened from several places (the header, the keyboard, the globe's field)
let paletteFn = null;
export function setPaletteHandler(fn) { paletteFn = fn; }
export function openSearch(scope) { if (paletteFn) paletteFn(scope || 'all'); }
