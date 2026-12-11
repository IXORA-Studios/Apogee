// Brand marks, drawn in one colour (IXORA: brands are accents, never the paint). Each SVG in public/logo is used as a
// mask over the current text colour, so a logo is ink on light and warm white on dark, like every other glyph.
// w: the wordmark's width ÷ height · m: a square-ish mark, where the brand has one. Companies without a file show a
// monogram until the logo is supplied (never a drawn imitation).
import { html } from '../proto/html.js';

export const LOGO = {
  spacex: { w: 8.179, m: 2.617 },
  nasa: { w: 3.587 },
  'blue-origin': { w: 5.932 },
  isro: { m: 1.044 },
  vast: { w: 6.946, m: 0.885 },
  axiom: { w: 3.295 },
  starlab: { w: 7.667 },
};
const url = (id, k) => `url(logo/${id}${k === 'm' ? '-m' : ''}.svg)`;

/** a logo at a given height; kind 'w' (wordmark) or 'm' (mark), falling back to the other; null when there is none */
export function logo(id, kind = 'w', h = 18, label) {
  const L = LOGO[id]; if (!L) return null;
  const k = L[kind] ? kind : kind === 'w' ? 'm' : 'w';
  return html`<span class="xlogo" role=${label ? 'img' : null} aria-label=${label || null} aria-hidden=${label ? null : 'true'}
    style=${`--lg:${url(id, k)};height:${h}px;width:${(h * L[k]).toFixed(1)}px`}></span>`;
}
export const hasLogo = id => !!LOGO[id];
export const hasMark = id => !!(LOGO[id] && LOGO[id].m);
/** two letters for a company with no logo yet: initials of a multi-word name, else the first two letters */
export function monogram(name) {
  const w = String(name || '').replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  if (!w.length) return '·';
  if (/^[A-Z]{2,5}$/.test(w[0])) return w[0].slice(0, 3);
  return (w.length > 1 ? w[0][0] + w[1][0] : w[0].slice(0, 2)).toUpperCase();
}
