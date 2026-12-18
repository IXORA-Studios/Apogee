// Typical flight profiles, for replays of flights whose own plan was never published (Launch Library has flight plans
// only for recent launches). Rounded times from each rocket's usual ascent; a replay built on one says so.
// The event names follow Launch Library's, so the drum's phases and glyphs read them the same way.

const F9_UP = [[0, 'Liftoff'], [72, 'Max-Q'], [150, 'MECO'], [153, 'Stage Separation'], [160, 'SES-1'], [190, 'Fairing Separation']];
const F9_SHIP = [[390, 'Entry Burn'], [495, 'Landing Burn'], [520, 'Landing']];
const F9_RTLS = [[165, 'Boostback'], [400, 'Entry Burn'], [445, 'Landing Burn'], [470, 'Landing']];

function falcon9(l, land) {
  const o = (l.orbit || '').toUpperCase(), up = F9_UP.slice(), dragon = /crew|dragon|crs-|ax-|axiom|polaris|fram2|vast-/i.test(l.mission || '');
  const ret = land === 'rtls' ? F9_RTLS : land === 'ship' ? F9_SHIP : [];
  if (dragon) return [...up.filter(e => e[1] !== 'Fairing Separation'), ...ret, [525, 'SECO-1'], [720, 'Dragon Separation']];
  if (/GTO|GSO|GEO/.test(o)) return [...up, ...ret, [520, 'SECO-1'], [1600, 'SES-2'], [1660, 'SECO-2'], [1960, 'Deploy']];
  if (/starlink/i.test(l.mission || '')) return [...up, ...ret, [525, 'SECO-1'], [3600, 'Deploy']];
  if (/SSO|PO/.test(o)) return [...up, ...ret, [520, 'SECO-1'], [3150, 'SES-2'], [3155, 'SECO-2'], [3300, 'Deploy']];
  return [...up, ...ret, [525, 'SECO-1'], [900, 'Deploy']];
}
const P = {
  'falcon-heavy': l => [[0, 'Liftoff'], [66, 'Max-Q'], [154, 'BECO'], [158, 'Side Booster Separation'], [175, 'Boostback'], [184, 'MECO'], [187, 'Stage Separation'], [195, 'SES-1'], [225, 'Fairing Separation'], [400, 'Entry Burn'], [470, 'Landing'], [515, 'SECO-1'], ...(/GTO|GSO|GEO|HEO/i.test(l.orbit || '') ? [[1600, 'SES-2'], [1660, 'SECO-2'], [2000, 'Deploy']] : [[900, 'Deploy']])],
  starship: (l, land) => [[0, 'Liftoff'], [62, 'Max-Q'], [161, 'Hot Staging'], [175, 'Boostback'], land === 'tower' ? [390, 'Booster Catch'] : [400, 'Booster Splashdown'], [515, 'SECO'], [2820, 'Entry'], [3900, 'Splashdown']],
  electron: () => [[0, 'Liftoff'], [70, 'Max-Q'], [150, 'MECO'], [153, 'Stage Separation'], [156, 'Stage 2 Ignition'], [185, 'Fairing Separation'], [540, 'SECO'], [560, 'Kick Stage Separation'], [3000, 'Deploy']],
  'new-glenn': (l, land) => [[0, 'Liftoff'], [70, 'Max-Q'], [190, 'MECO'], [193, 'Stage Separation'], [200, 'SES-1'], [215, 'Fairing Separation'], ...(land ? [[400, 'Entry Burn'], [560, 'Landing Burn'], [590, 'Landing']] : []), [790, 'SECO-1'], [1500, 'Deploy']],
  'new-shepard': () => [[0, 'Liftoff'], [60, 'Max-Q'], [140, 'MECO'], [165, 'Capsule Separation'], [245, 'Apogee'], [440, 'Booster Landing'], [610, 'Capsule Landing']],
  vulcan: () => [[0, 'Liftoff'], [55, 'Max-Q'], [100, 'SRB Separation'], [300, 'BECO'], [306, 'Stage Separation'], [316, 'Centaur Ignition'], [330, 'Fairing Separation'], [900, 'SECO-1'], [1800, 'Deploy']],
  'atlas-v': () => [[0, 'Liftoff'], [80, 'Max-Q'], [140, 'SRB Separation'], [250, 'BECO'], [256, 'Stage Separation'], [266, 'Centaur Ignition'], [275, 'Fairing Separation'], [900, 'MECO-1'], [1800, 'Deploy']],
  'ariane-6': () => [[0, 'Liftoff'], [70, 'Max-Q'], [135, 'Booster Separation'], [210, 'Fairing Separation'], [465, 'MECO'], [470, 'Stage Separation'], [480, 'Upper Stage Ignition'], [1500, 'SECO'], [1800, 'Deploy']],
  'vega-c': () => [[0, 'Liftoff'], [110, 'Stage Separation'], [210, 'Fairing Separation'], [420, 'Stage Separation'], [2400, 'Deploy']],
  soyuz: () => [[0, 'Liftoff'], [70, 'Max-Q'], [118, 'Booster Separation'], [160, 'Fairing Separation'], [288, 'Stage Separation'], [530, 'SECO'], [540, 'Spacecraft Separation']],
  h3: () => [[0, 'Liftoff'], [70, 'Max-Q'], [116, 'SRB Separation'], [215, 'Fairing Separation'], [298, 'MECO'], [306, 'Stage Separation'], [312, 'Stage 2 Ignition'], [990, 'SECO'], [1050, 'Deploy']],
  pslv: () => [[0, 'Liftoff'], [70, 'Strap-on Separation'], [110, 'Stage Separation'], [200, 'Fairing Separation'], [265, 'Stage Separation'], [530, 'Stage Separation'], [1000, 'SECO'], [1050, 'Deploy']],
  alpha: () => [[0, 'Liftoff'], [70, 'Max-Q'], [160, 'MECO'], [163, 'Stage Separation'], [195, 'Fairing Separation'], [520, 'SECO'], [3300, 'Deploy']],
};
const GENERIC = (l, strap) => [[0, 'Liftoff'], [70, 'Max-Q'], ...(strap ? [[140, 'Booster Separation']] : []), [165, 'MECO'], [168, 'Stage Separation'], [220, 'Fairing Separation'], [600, 'SECO'], ...(/GTO|GSO|GEO/i.test(l.orbit || '') ? [[1500, 'Deploy']] : [[750, 'Deploy']])];

/** how the booster came home, from Launch Library's landing name: rtls · ship · tower · null (none or expendable) */
export function landingKind(l) {
  const b = (l.boosters || [])[0], ld = b && b.landing; if (!ld || !ld.attempt) return null;
  const w = (ld.whereAbbr || ld.where || '').toUpperCase();
  if (/TOWER|\bOL[MP]\b|LAUNCH MOUNT|MECHAZILLA|CATCH/.test(w)) return 'tower';
  if (/^LZ|RTLS|LANDING ZONE/.test(w)) return 'rtls';
  return 'ship';
}

/** a typical timeline for a launch, as [seconds, name, ''], or null when nothing better than the generic is known */
export function typicalTimeline(l, vid) {
  const land = landingKind(l), rk = l.rocket || '';
  let ev;
  if (vid === 'falcon-9' || /falcon 9/i.test(rk)) ev = falcon9(l, land);
  else if (P[vid]) ev = P[vid](l, land);
  else if (/gslv|lvm3/i.test(rk)) ev = GENERIC(l, true);
  else ev = GENERIC(l, /long march (3b|5|7|2f)|angara a5|ariane 64|h-iia/i.test(rk));
  return ev.map(e => [e[0], e[1], '']);
}
