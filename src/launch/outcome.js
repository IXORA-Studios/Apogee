// What each Starship flight really did. Launch Library gives a flight's plan (its event times) and a bare result; a replay drawn
// from the plan shows a booster caught that was lost at sea. So the flights that have happened carry their own record here:
// the events as they came, and how each half ended. Sources, looked up 1 January 2027: the timelines and results on Wikipedia's
// pages for flights 1 to 15, its list of Starship launches, Spaceflight Now and Astronomy for 14 and 15, and our own reading of
// the webcast for 16. What none of them gives is marked "est."; the path in between is always an estimate.
//
// booster, ship: { how, t, … }, null when it never flew alone
//   how  catch: held by the tower · water: set down softly on the sea · hard: hit the sea · lost: gone in the air
//   t    seconds from liftoff · km: how far from the pad it came down (est.) · at: [lat, lon] of the splashdown (about)
//   tl   when it would have come down, for one lost on the way · h: its height when it was lost, km · v: how fast it hit, m/s
//   cut  when a ship's engines gave out on the climb, hc: how high it was then, km · k: its planned cutoff
// turn: from when, and how fast (degrees a second), a craft out of control turns over

const UP = (q, meco, sep, bb, end, jet) => [[2, 'Liftoff'], [q, 'Max-Q'], [meco, 'MECO'], [sep, 'Stage 2 Separation'], [bb, 'Booster Boostback Burn Startup'], ...(end ? [[end, 'Booster Boostback Burn Shutdown']] : []), ...(jet ? [[jet, 'Booster Hot Stage Jettison']] : [])];
const LB = 'Stage 1 Landing Burn', CATCH = 'Booster Catch', DOWN = 'Booster Splashdown', HIT = 'Booster Hits the Water', GONE = 'Booster Lost';
const HOME = (e, tr, sub, flip, burn, down, name = 'Starship Splashdown') => [[e, 'Atmospheric Entry'], [tr, 'Starship Transonic'], [sub, 'Starship Subsonic'], ...[[flip, 'Landing Flip'], [burn, 'Starship Landing Burn']].sort((a, b) => a[0] - b[0]), [down, name]];
const DEPLOY = (a, b) => [[a, 'Payload Deployment Sequence Start'], [b, 'Payload Deployment Sequence End']];
const INDIAN = [-19, 107];   // given for flights 10 and 11; the others aimed for the same waters

export const FLIGHTS = {
  '2023-04-20': { n: 1, block: 1, apogee: 39, turn: { who: 'stack', t: 169, rate: 17 }, story: 'The stages never separated. The stack turned over and was destroyed four minutes into the flight.',
    tl: [[0, 'Liftoff'], [169, 'Control Lost'], [190, 'Destruct Command'], [241, 'Vehicle Lost']], booster: null, ship: { how: 'lost', t: 241 },
    stack: { h: [[0, 0], [30, 1], [60, 5], [90, 12], [120, 21.5], [150, 31], [169, 36], [193, 39], [215, 36.5], [241, 29]], flat: [[0, 0], [30, .02], [60, .09], [120, .32], [169, .46], [241, .36]] } },   // 39 km at the top and 29 at the end are given; the rest is est.
  '2023-11-18': { n: 2, block: 1, story: 'The booster broke up during its boostback burn. The ship was destroyed eight minutes into the flight, 149 km up.',
    tl: [...UP(52, 159, 161, 173), [201, GONE], [485, 'Ship Lost']], booster: { how: 'lost', t: 201, tl: 408, km: 30 }, ship: { how: 'lost', t: 485, cut: 485, k: 513, hc: 149 } },
  '2024-03-14': { n: 3, block: 1, apogee: 234, story: 'The booster was lost 462 m above the Gulf. The ship reached space, rolled out of control and was lost in the entry.',
    tl: [...UP(52, 162, 164, 175, 230), [406, LB], [421, GONE], [515, 'SECO-1'], [716, 'Payload Door Open'], [1471, 'Propellant Transfer Demo'], [2945, 'Atmospheric Entry'], [2981, 'Ship Lost']],
    booster: { how: 'lost', t: 421, tl: 440, km: 60 }, ship: { how: 'lost', t: 2981, tl: 3879, h: 65, at: INDIAN }, turn: { who: 'ship', t: 2700, rate: 3 } },
  '2024-06-06': { n: 4, block: 1, apogee: 213, story: 'Both halves set down softly: the booster in the Gulf, the ship in the Indian Ocean.',
    tl: [...UP(62, 166, 171, 177, 227, 244), [429, LB], [444, DOWN], [517, 'SECO-1'], ...HOME(2694, 3797, 3818, 3936, 3939, 3956)], booster: { how: 'water', t: 444, km: 30 }, ship: { how: 'water', t: 3956, at: INDIAN } },
  '2024-10-13': { n: 5, block: 1, apogee: 212, story: 'The first booster caught by the tower. The ship set down in the Indian Ocean.',
    tl: [...UP(62, 155, 160, 165, 221, 223), [390, LB], [414, CATCH], [507, 'SECO-1'], ...HOME(2883, 3754, 3823, 3915, 3920, 3940)], booster: { how: 'catch', t: 414 }, ship: { how: 'water', t: 3940, at: INDIAN } },
  '2024-11-19': { n: 6, block: 1, apogee: 228, story: 'The catch was called off and the booster set down in the Gulf. The ship set down in the Indian Ocean.', off: true,
    tl: [...UP(62, 152, 159, 164, 218, 220), [394, LB], [411, DOWN], [507, 'SECO-1'], [2266, 'SEB-2'], ...HOME(2833, 3726, 3792, 3896, 3901, 3924)], booster: { how: 'water', t: 411, km: 32 }, ship: { how: 'water', t: 3924, at: INDIAN } },
  '2025-01-16': { n: 7, block: 2, story: 'The tower caught the booster. The ship lost its engines on the climb and was destroyed.',
    tl: [...UP(62, 152, 160, 164, 218, 222), [391, LB], [415, CATCH], [459, 'Ship Engines Fail'], [506, 'Ship Contact Lost'], [683, 'Ship Lost']], booster: { how: 'catch', t: 415 }, ship: { how: 'lost', t: 683, cut: 506, k: 533, hc: 146 } },
  '2025-03-06': { n: 8, block: 2, story: 'The tower caught the booster. The ship lost engines on the climb, spun and was destroyed.', turn: { who: 'ship', t: 486, rate: 40 },
    tl: [...UP(62, 152, 160, 165, 246, 248), [394, LB], [422, CATCH], [484, 'Ship Engines Fail'], [575, 'Ship Lost']], booster: { how: 'catch', t: 422 }, ship: { how: 'lost', t: 575, cut: 484, k: 524, hc: 146 } },
  '2025-05-27': { n: 9, block: 2, apogee: 190, story: 'The booster broke up as it lit its landing burn. The ship reached space, lost control and broke up in the entry.', turn: { who: 'ship', t: 1800, rate: 4 },
    tl: [...UP(62, 155, 157, 167, 207, 209), [374, LB], [376, GONE], [540, 'SECO-1'], [2808, 'Ship Lost']], booster: { how: 'lost', t: 376, tl: 388, km: 32 }, ship: { how: 'lost', t: 2808, tl: 3998, h: 59, at: INDIAN } },
  '2025-08-26': { n: 10, block: 2, apogee: 220, sats: 8, story: 'Both halves set down softly: the booster in the Gulf, the ship in the Indian Ocean.',
    tl: [...UP(62, 156, 158, 168, 218, 220), [380, LB], [411, DOWN], [537, 'SECO-1'], ...DEPLOY(1107, 1532), [2268, 'SEB-2'], ...HOME(2849, 3795, 3870, 3974, 3980, 3990)], booster: { how: 'water', t: 411, km: 32 }, ship: { how: 'water', t: 3990, at: INDIAN } },
  '2025-10-13': { n: 11, block: 2, apogee: 192, sats: 8, story: 'Both halves set down softly: the booster in the Gulf, the ship in the Indian Ocean.',
    tl: [...UP(62, 157, 159, 169, 218, 220), [380, LB], [396, DOWN], [538, 'SECO-1'], ...DEPLOY(1113, 1533), [2269, 'SEB-2'], ...HOME(2863, 3810, 3832, 3960, 3958, 3985)], booster: { how: 'water', t: 396, km: 32 }, ship: { how: 'water', t: 3985, at: INDIAN } },
  '2026-05-22': { n: 12, block: 3, apogee: 195, inc: 28, south: true, sats: 22, story: 'The boostback burn failed and the booster hit the Gulf at 1,450 km/h. The ship set down in the Indian Ocean.',
    // the ship's engines ran a minute longer after one failed, so its way home is the plan's, moved to the splashdown that was seen (est.)
    tl: [[0, 'Liftoff'], [45, 'Max-Q'], [142, 'MECO'], [144, 'Stage 2 Separation'], [150, 'Booster Boostback Burn Startup'], [169, 'Booster Boostback Burn Shutdown'], [380, HIT], [553, 'SECO-1'], ...DEPLOY(1057, 1635), ...HOME(2923, 3805, 3844, 3964, 3962, 3982)],
    booster: { how: 'hard', t: 380, km: 250, v: 403 }, ship: { how: 'water', t: 3982, at: INDIAN } },
  '2026-07-24': { n: 13, block: 3, apogee: 195, inc: 28, south: true, sats: 20, story: 'Too few engines lit for the landing and the booster hit the Gulf hard. The ship set down in the Indian Ocean and was recovered.',
    tl: [[0, 'Liftoff'], [58, 'Max-Q'], [138, 'MECO'], [141, 'Stage 2 Separation'], [145, 'Booster Boostback Burn Startup'], [175, 'Booster Boostback Burn Shutdown'], [387, LB], [413, HIT], [485, 'SECO-1'], ...DEPLOY(1000, 1659), [2338, 'SEB-2'], ...HOME(2850, 3743, 3781, 3903, 3901, 3921)],
    booster: { how: 'hard', t: 413, km: 30, v: 120 }, ship: { how: 'water', t: 3921, at: INDIAN } },
  '2026-09-28': { n: 14, block: 3, sats: 26, story: 'The first Starship in orbit. An engine failed on the climb, so it came down early, north of Hawaii. The booster set down in the Gulf.',
    // the plan was ten hours; the entry's times are the plan's, moved to the splashdown that was seen (est.)
    tl: [[0, 'Liftoff'], [58, 'Max-Q'], [140, 'MECO'], [142, 'Stage 2 Separation'], [147, 'Booster Boostback Burn Startup'], [187, 'Booster Boostback Burn Shutdown'], [395, LB], [421, DOWN], [491, 'SECO-1'], [1528, 'Orbital Insertion Burn Start'], [1547, 'Orbital Insertion Burn End'], ...DEPLOY(2058, 3890), [7920, 'Deorbit Burn Start'], [7931, 'Deorbit Burn End'], ...HOME(10014, 11132, 11169, 11295, 11293, 11312)],
    booster: { how: 'water', t: 421, km: 30 }, ship: { how: 'water', t: 11312, sea: 'the Pacific' } },
  '2026-11-13': { n: 15, block: 3, sats: 26, story: 'The booster ran low on fuel, gave up the catch and was destroyed just above the Gulf. A day later the tower caught the ship, the first one ever.', off: true,
    tl: [[0, 'Liftoff'], [58, 'Max-Q'], [139, 'MECO'], [141, 'Stage 2 Separation'], [146, 'Booster Boostback Burn Startup'], [182, 'Booster Boostback Burn Shutdown'], [370, LB], [395, GONE], [489, 'SECO-1'], [1570, 'Orbital Insertion Burn Start'], [1590, 'Orbital Insertion Burn End'], ...DEPLOY(2101, 4660), [5266, 'Starship Return Check'], [26135, 'Starship Return Check'], [74515, 'Starship Return Check'], [77757, 'Deorbit Burn Start'], [77767, 'Deorbit Burn End'], ...HOME(79846, 80974, 81013, 81138, 81136, 81152, 'Starship Catch')],
    booster: { how: 'lost', t: 395, tl: 395, km: 8 }, ship: { how: 'catch', t: 81152 } },
  '2026-12-21': { n: 16, block: 3, sats: 24, story: 'The tower caught the booster, and the ship a day later. The first time both came home.',
    tl: [[0, 'Liftoff'], [58, 'Max-Q'], [138, 'MECO'], [140, 'Stage 2 Separation'], [145, 'Booster Boostback Burn Startup'], [182, 'Booster Boostback Burn Shutdown'], [364, LB], [389, CATCH], [488, 'SECO-1'], [1556, 'Orbital Insertion Burn Start'], [1576, 'Orbital Insertion Burn End'], ...DEPLOY(2087, 4510), [5256, 'Starship Return Check'], [25373, 'Starship Return Check'], [74312, 'Starship Return Check'], [77700, 'Deorbit Burn Start'], [77710, 'Deorbit Burn End'], ...HOME(79755, 80901, 80941, 81066, 81064, 81083, 'Starship Catch')],
    booster: { how: 'catch', t: 389 }, ship: { how: 'catch', t: 81083 } },
};

const DONE = new Set(['Success', 'Failure', 'Partial Failure']);
/** the record of a finished Starship flight, or null */
export const recordOf = l => (l && l.net && DONE.has(l.status) && /^starship(?! proto)/i.test(l.rocket || '') ? FLIGHTS[String(l.net).slice(0, 10)] || null : null);

const WORDS = { catch: ['Caught by the tower', 'caught'], water: ['Set down softly in the Gulf', 'set down at sea'], hard: ['Hit the Gulf hard', 'hit the sea'], lost: ['Lost over the Gulf', 'lost'] };
/** a launch as it was flown: its timeline and its booster's landing say what happened, not what was planned. Any other launch comes back as it is */
export function asFlown(l) {
  const r = l && !l.flown ? recordOf(l) : null; if (!r) return l;
  const out = { ...l, flown: r, planned: l.timeline || [], timeline: [...(l.typical ? [] : (l.timeline || []).filter(e => e[0] < 0)), ...r.tl.map(e => [e[0], e[1], ''])], typical: false };
  const b = r.booster, B = (l.boosters || [])[0];
  if (B) {
    const [say, short] = b ? WORDS[b.how] : ['Lost with the ship', 'lost'], off = r.off ? 'Catch called off. ' : '', ld = B.landing || {};
    const landing = b && b.how === 'catch' ? { ...ld, attempt: true, success: true, say, short }
      : { attempt: !!b, success: !!b && b.how === 'water', where: 'the Gulf', whereAbbr: 'the Gulf', kind: null, kindAbbr: null, km: b ? b.km : null, lat: null, lon: null, say: off + say, short: r.off ? 'catch called off' : short };
    out.boosters = [{ ...B, landing }, ...l.boosters.slice(1)];
  }
  return out;
}

/** how long a flight is watched after its last event: a splashdown or a loss for ten seconds more */
export const tail = l => (l && l.flown && l.flown.ship.how !== 'catch' ? 10 : 0);

/** what the numbers and the picture rest on */
export function source(l) {
  const f = l.flown; if (f) return f.story + ' Events as flown; the path between them is estimated.' + (f.block < 3 ? ' Drawn with today’s Starship.' : '');
  if (l.status === 'Failure' || l.status === 'Partial Failure') return 'This flight did not go to plan. The replay shows the plan, not what happened.';
  return 'Estimated from the published flight plan, not live telemetry';
}
