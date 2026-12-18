// The rocket in the Now page's next-up slice. Starship stands as the real model (Sam's Starbase model: renders of its
// booster and ship, public/img/stack-*.webp, made with scripts/render-stack.html). A rocket with no model yet shows a
// plain silhouette of its family, read from its name, and "Landing Soon" in the brand face: a silhouette, never an
// imitation drawing. Silhouettes are drawn in a 30-wide box, as tall as the family is slender.
import { html } from './html.js';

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

/** the slice's rocket, h px tall at most: the model where there is one, else the silhouette and "Landing Soon" */
export function rocketArt(rocket, h) {
  const fam = familyOf(rocket);
  if (fam === 'starship') return html`<span class="nrm"><img class="nrk nrkl" src="img/stack-light.webp" alt="" decoding="async" width="117" height="820"/><img class="nrk nrkd" src="img/stack-dark.webp" alt="" decoding="async" width="117" height="820"/></span>`;
  const f = F[fam], w = h * 30 / f[0];
  return html`<span class="nrm nrs"><svg class="nrk" aria-hidden="true" viewBox=${'0 0 30 ' + f[0]} width=${w.toFixed(1)} height=${h}><path d=${f[1] + f[2]}></path></svg><span class="nrsoon">Landing Soon</span></span>`;
}
