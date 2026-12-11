// The engines of each stage, ring by ring: n engines on a ring of radius r (metres), first one at angle a;
// exit: nozzle exit radius; vac: a vacuum nozzle. The plume engine and the replay panel's engine maps both read it.
export const ENGINES = {
  superHeavy: { prop: 'methalox', exitY: -0.95, rings: [{ n: 3, r: 0.9, exit: 0.73, a: 0 }, { n: 10, r: 2.45, exit: 0.73, a: 0.2 }, { n: 20, r: 3.75, exit: 0.73, a: 0.05 }] },
  starship: { prop: 'methalox', exitY: -0.45, rings: [{ n: 3, r: 1.35, exit: 0.8, a: 0, y: 0.5 }, { n: 3, r: 3.0, exit: 1.27, a: Math.PI / 3, vac: 1 }] },
  // for later rockets: the same shape of description
  falcon9: { prop: 'kerolox', exitY: -0.3, rings: [{ n: 1, r: 0, exit: 0.46, a: 0 }, { n: 8, r: 1.25, exit: 0.46, a: 0 }] },
  falcon9Upper: { prop: 'kerolox', exitY: -0.3, rings: [{ n: 1, r: 0, exit: 1.6, a: 0, vac: 1 }] }, // used by the replay panel's engine map only
};
