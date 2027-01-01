// Starship generations, for the drawings and (when a model of each arrives) the near view. Metres; 9 m across.
// V3 (Block 3) has flown since Flight 12: a 124.4 m stack, Super Heavy about 72 m with three larger grid fins and the
// hot-staging ring built in, the ship about 52 m. V4 is planned for 2027: Musk (15 Nov 2026) gives a ship of about
// 70 m with nine engines (three more Raptor Vacuums); the booster's height isn't given yet, so it stays at V3's.
export const STARSHIP = {
  V3: { booster: 72.3, ship: 52.1, fins: 3, rvac: 3 },
  V4: { booster: 72.3, ship: 70, fins: 3, rvac: 6, planned: true },
};
/** which generation a launch flies: V4 once a launch says so (its rocket or name), V3 otherwise */
export function starshipGen(...names) { return names.some(n => /\bV4\b|block\s*4/i.test(String(n || ''))) ? 'V4' : 'V3'; }

// V3's outside, in metres up each vehicle (sources: docs/starship-v3.md; pin and door as measured on the finished model). `pin`: the underside of the catch pins, which rest on
// the tower's arms; `door`: the payload slot, `doorHalf` degrees either side of the lee side; `fin`: the grid fins
export const SHIP = { h: 52.1, r: 4.5, nose: 38.4, tileStep: 39.5, pin: 38.98, door: [34.48, 35.34], doorHalf: 55.2 };
export const BOOSTER = { h: 71.96, r: 4.5, skirt: 2.75, truss: 68.3, dome: 71.2, fin: [64.8, 65.9], pin: 64.7 };
