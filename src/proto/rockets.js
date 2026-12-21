// The rocket in the Now page's next-up slice. Until a rocket has a model that is right for it, the slice shows a plain
// silhouette of its family, read from its name, and "Landing Soon" in the brand face: a silhouette, never an imitation
// drawing. Starship's is drawn to scale for its generation (V3 now, V4 when a launch says so: src/launch/starship.js);
// when the supplied V3 model lands, renders of it go in public/img (scripts/render-stack.html) and replace the silhouette.
// Silhouettes are drawn in a 30-wide box, as tall as the family is slender.
import { html } from './html.js';
import { STARSHIP, starshipGen } from '../launch/starship.js';

// each: [viewBox height, body path (the metal), detail path (fins, flaps, bands: drawn darker)]
const F = {
  // Starship on Super Heavy: ogive nose, forward and aft flaps, hot-staging ring, grid fins, engine skirt
  starship: [260, 'M15 3C20 11 22 21 22 33V112H8V33C8 21 10 11 15 3ZM8 118H22V255H8Z',
    'M8 31 4.2 38V47L8 45ZM22 31 25.8 38V47L22 45ZM8 86 2.5 97V111H8ZM22 86 27.5 97V111H22ZM8 112H22V118H8ZM8 123H4.5V131H8ZM22 123H25.5V131H22ZM8 255 7 259H23L22 255Z'],
  // a slender core with an interstage band and a payload fairing (Falcon 9 and its kind)
  falcon: [240, 'M15 6C19.5 12 20.5 22 20.5 34V60H9.5V34C9.5 22 10.5 12 15 6ZM11 60H19V236H11Z',
    'M11 72H19V80H11ZM11 214 8.5 224V236H11ZM19 214 21.5 224V236H19ZM10 236H20V239H10Z'],
  // three cores side by side, the centre one carrying the fairing (Falcon Heavy)
  heavy: [240, 'M15 6C19.5 12 20.5 22 20.5 34V60H9.5V34C9.5 22 10.5 12 15 6ZM11 60H19V236H11ZM2 84C2 79 3.5 75 5.5 73 7.5 75 9 79 9 84V236H2ZM21 84C21 79 22.5 75 24.5 73 26.5 75 28 79 28 84V236H21Z',
    'M11 72H19V80H11ZM2 228H9V236H2ZM21 228H28V236H21ZM1 236H29V239H1Z'],
  // a core with two strap-on boosters (Long March, Ariane 6, Soyuz, Vulcan, H3 and the like)
  strap: [220, 'M15 8C19 14 20 22 20 32V56H10V32C10 22 11 14 15 8ZM11 56H19V216H11ZM5 132C5 126 6.5 122 8 120 9.5 122 11 126 11 132V214H5ZM19 132C19 126 20.5 122 22 120 23.5 122 25 126 25 132V214H19Z',
    'M11 104H19V110H11ZM4.5 214H11.5V218H4.5ZM18.5 214H25.5V218H18.5Z'],
  // a small two-stage rocket with a fairing (Electron, Kuaizhou, Vega)
  small: [180, 'M15 10C19 16 20 24 20 34V54H10V34C10 24 11 16 15 10ZM11 54H19V176H11Z',
    'M11 92H19V98H11ZM11 160 8.5 168V176H11ZM19 160 21.5 168V176H19Z'],
  // anything else: a two-stage rocket with a fairing
  generic: [220, 'M15 8C19.5 14 20.5 24 20.5 34V58H9.5V34C9.5 24 10.5 14 15 8ZM11 58H19V216H11Z',
    'M11 110H19V116H11ZM11 196 8 206V216H11ZM19 196 22 206V216H19Z'],
};

/** the silhouette family for a rocket's name */
export function familyOf(rocket) {
  const r = String(rocket || '');
  if (/starship|super heavy/i.test(r)) return 'starship';
  if (/falcon heavy/i.test(r)) return 'heavy';
  if (/falcon 9|new glenn|neutron|terran|eris|antares|minerva/i.test(r)) return 'falcon';
  if (/long march (2f|3b|3c|5|7|8|10)|ariane 6|soyuz|angara a5|vulcan|atlas|\bh3\b|h-iia|gslv|lvm3|pslv|delta/i.test(r)) return 'strap';
  if (/electron|kuaizhou|vega|ceres|kinetica|hyperbola|zhuque|gravity|jielong|spectrum|rfa|alpha/i.test(r)) return 'small';
  return 'generic';
}

/** Starship and Super Heavy to scale for a generation: 9 m is 14 units across (x 8 to 22). Ogive nose with its
 * forward flaps, the ship's aft flaps, the hot-staging ring, two of the three grid fins in profile, the engine skirt */
export function starshipShape(gen = 'V3') {
  const g = STARSHIP[gen] || STARSHIP.V3, k = 14 / 9, f = n => +n.toFixed(1), y0 = 3, nose = 13 * k;
  const yS = y0 + g.ship * k, ring = 1.8 * k, yB = yS + g.booster * k, H = Math.ceil(yB + 5);
  const a = y0 + nose * .55, b = yS - 1, c = yS + ring;
  const body = `M15 ${y0}C20 ${f(y0 + nose * .3)} 22 ${f(y0 + nose * .62)} 22 ${f(y0 + nose)}V${f(yS)}H8V${f(y0 + nose)}C8 ${f(y0 + nose * .62)} 10 ${f(y0 + nose * .3)} 15 ${y0}Z` +
    `M8 ${f(c + .7)}H22V${f(yB)}H8Z`;
  const fl = 12 * k, af = 13 * k;
  const det = `M8 ${f(a)} 4.2 ${f(a + 6)}V${f(a + fl)}L8 ${f(a + fl - 2)}ZM22 ${f(a)} 25.8 ${f(a + 6)}V${f(a + fl)}L22 ${f(a + fl - 2)}Z` +
    `M8 ${f(b - af)} 2.8 ${f(b - af + 9)}V${f(b)}H8ZM22 ${f(b - af)} 27.2 ${f(b - af + 9)}V${f(b)}H22Z` +
    `M8.6 ${f(yS + .5)}H21.4V${f(c)}H8.6Z` +
    `M8 ${f(c + 3)}H3.8V${f(c + 10)}H8ZM22 ${f(c + 3)}H26.2V${f(c + 10)}H22Z` +
    `M8 ${f(yB)} 7 ${f(yB + 4)}H23L22 ${f(yB)}Z`;
  return [H, body, det];
}

/** the slice's rocket, h px tall at most: a silhouette and "Landing Soon" until the rocket has a model that's right */
export function rocketArt(rocket, h, name) {
  const fam = familyOf(rocket), f = fam === 'starship' ? starshipShape(starshipGen(rocket, name)) : F[fam], w = h * 30 / f[0];
  return html`<span class="nrm nrs"><svg class="nrk" aria-hidden="true" viewBox=${'0 0 30 ' + f[0]} width=${w.toFixed(1)} height=${h}><path d=${f[1] + f[2]}></path></svg><span class="nrsoon">Landing Soon</span></span>`;
}
