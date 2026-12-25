// Rocket families and members, shared by the data job (scripts/fetch-data.mjs) and the app.
// Pure functions and data only — no imports from the page, no DOM, no network.

const slug = s => String(s || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-|-$/g, '');

const lmMember = code => [
  'long-march-' + code.toLowerCase(),
  'Long March ' + code,
  new RegExp('^(?:Long\\s+March|Chang\\s+Zheng|CZ)[\\s-]+' + code + '(?![A-Z0-9])', 'i'),
];

// One table of rocket families with a match pattern per member.
// Order matters where one prefix can overlap another (e.g. Soyuz-5 before Soyuz,
// Starship prototypes before Starship, Vega C before Vega, Delta IV Heavy before Delta IV,
// Atlas III before Atlas II, LVM3 before GSLV, Kuaizhou 11 before Kuaizhou 1).
export const ROCKET_FAMILIES = [
  {
    family: 'falcon', familyName: 'Falcon',
    members: [
      ['falcon-1', 'Falcon 1', /^Falcon\s+1\b/i],
      ['falcon-9', 'Falcon 9', /^Falcon\s+9\b/i],
      ['falcon-heavy', 'Falcon Heavy', /^Falcon\s+Heavy\b/i],
    ],
  },
  {
    family: 'starship', familyName: 'Starship',
    members: [
      ['starship-prototypes', 'Starship prototypes', /^Starship\s+Prototypes?\b/i],
      ['starship', 'Starship', /^(?:Starship|Super\s+Heavy)\b/i],
    ],
  },
  {
    family: 'long-march', familyName: 'Long March',
    members: [
      ...[
        '2C', '2D', '2F',
        '3A', '3B', '3C', '3',
        '4B', '4C',
        '5B', '5',
        '6A', '6C', '6',
        '7A', '7',
        '8A', '8',
        '10A', '10B', '10',
        '11',
        '12A', '12B', '12',
      ].map(lmMember),
      ['long-march', 'Long March', /^(?:Long\s+March|Chang\s+Zheng|CZ)(?:\s*\(.*\))?$/i],
    ],
  },
  // Soyuz-5 is a different rocket (Irtysh), so it is its own family.
  {
    family: 'soyuz-5', familyName: 'Soyuz-5',
    members: [
      ['soyuz-5', 'Soyuz-5', /^Soyuz[\s-]*5\b/i],
    ],
  },
  {
    family: 'soyuz', familyName: 'Soyuz',
    members: [
      ['soyuz-u', 'Soyuz-U', /^Soyuz[\s-]+U\b/i],
      ['soyuz-fg', 'Soyuz-FG', /^Soyuz[\s-]+FG\b/i],
      ['soyuz-2-1a', 'Soyuz 2.1a', /^Soyuz[\s-]+(?:2\.1a|ST[\s-]*A)\b/i],
      ['soyuz-2-1b', 'Soyuz 2.1b', /^Soyuz[\s-]+(?:2\.1b|ST[\s-]*B)\b/i],
      ['soyuz-2-1v', 'Soyuz 2.1v', /^Soyuz[\s-]+2\.1v\b/i],
      ['molniya-m', 'Molniya-M', /^Molniya[\s-]+M\b/i],
      ['soyuz', 'Soyuz', /^Soyuz$/i],
    ],
  },
  {
    family: 'ariane', familyName: 'Ariane',
    members: [
      ['ariane-4', 'Ariane 4', /^Ariane\s+4\d*[A-Z]*\b/i],
      ['ariane-5', 'Ariane 5', /^Ariane\s+5\b/i],
      ['ariane-6', 'Ariane 6', /^Ariane\s+6\d*\b/i],
    ],
  },
  {
    family: 'vega', familyName: 'Vega',
    members: [
      ['vega-c', 'Vega C', /^Vega[\s-]+C\b/i],
      ['vega', 'Vega', /^Vega\b/i],
    ],
  },
  {
    family: 'atlas', familyName: 'Atlas',
    members: [
      ['atlas-iii', 'Atlas III', /^Atlas\s+III[A-Z]*\b/i],
      ['atlas-ii', 'Atlas II', /^Atlas\s+II[A-Z]*\b/i],
      ['atlas-v', 'Atlas V', /^Atlas\s+V\b/i],
    ],
  },
  {
    family: 'delta', familyName: 'Delta',
    members: [
      ['delta-iv-heavy', 'Delta IV Heavy', /^Delta\s+IV\s+Heavy\b/i],
      ['delta-iv', 'Delta IV', /^Delta\s+IV\b/i],
      ['delta-iii', 'Delta III', /^Delta\s+III\b/i],
      ['delta-ii', 'Delta II', /^Delta\s+II\b/i],
    ],
  },
  {
    family: 'titan', familyName: 'Titan',
    members: [
      ['titan-ii', 'Titan II', /^Titan\s+(?:II\b|2\d\d)/i],
      ['titan-iv', 'Titan IV', /^Titan\s+(?:IV[A-Z]?\b|4\d\d)/i],
    ],
  },
  {
    family: 'proton', familyName: 'Proton',
    members: [
      ['proton-k', 'Proton-K', /^Proton[\s-]+K\b/i],
      ['proton-m', 'Proton-M', /^Proton[\s-]+M\b/i],
      ['proton', 'Proton', /^Proton$/i],
    ],
  },
  {
    family: 'angara', familyName: 'Angara',
    members: [
      ['angara-1-2', 'Angara 1.2', /^Angara[\s-]+1\.2/i],
      ['angara-a5', 'Angara A5', /^Angara[\s-]+A5\b/i],
    ],
  },
  {
    family: 'zenit', familyName: 'Zenit',
    members: [
      ['zenit-2', 'Zenit-2', /^Zenit[\s-]*2(?:\b|[A-Z])/i],
      ['zenit-3', 'Zenit-3', /^Zenit[\s-]*3(?:\b|[A-Z])/i],
      ['zenit', 'Zenit', /^Zenit$/i],
    ],
  },
  {
    family: 'tsiklon', familyName: 'Tsiklon',
    members: [
      ['tsiklon-2', 'Tsiklon-2', /^Tsiklon[\s-]*2\b/i],
      ['tsiklon-3', 'Tsiklon-3', /^Tsiklon[\s-]*3\b/i],
      ['tsiklon', 'Tsiklon', /^Tsiklon\b/i],
    ],
  },
  {
    family: 'antares', familyName: 'Antares',
    members: [
      ['antares-110', 'Antares 110', /^Antares\s+110\b/i],
      ['antares-120', 'Antares 120', /^Antares\s+120\b/i],
      ['antares-130', 'Antares 130', /^Antares\s+130\b/i],
      ['antares-230', 'Antares 230', /^Antares\s+230\b/i],
      ['antares-330', 'Antares 330', /^Antares\s+330\b/i],
      ['antares', 'Antares', /^Antares\b/i],
    ],
  },
  {
    family: 'minotaur', familyName: 'Minotaur',
    members: [
      ['minotaur-c', 'Minotaur-C', /^Minotaur[\s-]+C\b/i],
      ['minotaur-iv', 'Minotaur IV', /^Minotaur\s+IV\b/i],
      ['minotaur-v', 'Minotaur V', /^Minotaur\s+V\b/i],
      ['minotaur-i', 'Minotaur I', /^Minotaur\s+I(?![IVX])/i],
      ['minotaur', 'Minotaur', /^Minotaur\b/i],
    ],
  },
  {
    family: 'pegasus', familyName: 'Pegasus',
    members: [
      ['pegasus', 'Pegasus', /^Pegasus\b/i],
    ],
  },
  {
    family: 'pslv', familyName: 'PSLV',
    members: [
      ['pslv', 'PSLV', /^PSLV\b/i],
    ],
  },
  {
    family: 'gslv', familyName: 'GSLV',
    members: [
      ['lvm3', 'LVM3', /^(?:LVM[\s-]*3|Launch\s+Vehicle\s+Mark[\s-]*3|GSLV\s+Mk\.?\s*(?:III|3))\b/i],
      ['gslv', 'GSLV', /^GSLV\b/i],
    ],
  },
  {
    family: 'h-series', familyName: 'H series',
    members: [
      ['h-iia', 'H-IIA', /^H-?IIA\b/i],
      ['h-iib', 'H-IIB', /^H-?IIB\b/i],
      ['h3', 'H3', /^H3(?:\b|-)/i],
    ],
  },
  {
    family: 'vulcan', familyName: 'Vulcan',
    members: [
      ['vulcan', 'Vulcan', /^Vulcan\b/i],
    ],
  },
  {
    family: 'new-glenn', familyName: 'New Glenn',
    members: [
      ['new-glenn', 'New Glenn', /^New\s+Glenn\b/i],
    ],
  },
  {
    family: 'new-shepard', familyName: 'New Shepard',
    members: [
      ['new-shepard', 'New Shepard', /^New\s+Shepard\b/i],
    ],
  },
  {
    family: 'electron', familyName: 'Electron',
    members: [
      ['electron', 'Electron', /^Electron\b/i],
    ],
  },
  {
    family: 'alpha', familyName: 'Alpha',
    members: [
      ['alpha', 'Alpha', /^(?:Firefly\s+)?Alpha\b/i],
    ],
  },
  {
    family: 'sls', familyName: 'SLS',
    members: [
      ['sls', 'SLS', /^(?:Space\s+Launch\s+System\b|SLS\b)/i],
    ],
  },
  {
    family: 'space-shuttle', familyName: 'Space Shuttle',
    members: [
      ['space-shuttle', 'Space Shuttle', /^Space\s+Shuttle\b/i],
    ],
  },
  {
    family: 'zhuque', familyName: 'Zhuque',
    members: [
      ['zhuque-1', 'Zhuque-1', /^Zhuque[\s-]*1\b/i],
      ['zhuque-2', 'Zhuque-2', /^Zhuque[\s-]*2[A-Z]?\b/i],
      ['zhuque-3', 'Zhuque-3', /^Zhuque[\s-]*3[A-Z]?\b/i],
      ['zhuque', 'Zhuque', /^Zhuque\b/i],
    ],
  },
  {
    family: 'kuaizhou', familyName: 'Kuaizhou',
    members: [
      ['kuaizhou-11', 'Kuaizhou 11', /^Kuaizhou[\s-]*11\b/i],
      ['kuaizhou-1a', 'Kuaizhou 1A', /^Kuaizhou[\s-]*1A\b/i],
      ['kuaizhou-1', 'Kuaizhou 1', /^Kuaizhou[\s-]*1\b/i],
      ['kuaizhou', 'Kuaizhou', /^Kuaizhou\b/i],
    ],
  },
  {
    family: 'ceres', familyName: 'Ceres',
    members: [
      ['ceres-1', 'Ceres-1', /^Ceres[\s-]*1[A-Z]?\b/i],
      ['ceres-2', 'Ceres-2', /^Ceres[\s-]*2[A-Z]?\b/i],
      ['ceres', 'Ceres', /^Ceres\b/i],
    ],
  },
  {
    family: 'kinetica', familyName: 'Kinetica',
    members: [
      ['kinetica-1', 'Kinetica 1', /^(?:Kinetica|Lijian)[\s-]*1\b/i],
      ['kinetica-2', 'Kinetica 2', /^(?:Kinetica|Lijian)[\s-]*2\b/i],
      ['kinetica', 'Kinetica', /^(?:Kinetica|Lijian)\b/i],
    ],
  },
  {
    family: 'smart-dragon', familyName: 'Smart Dragon',
    members: [
      ['smart-dragon-1', 'Smart Dragon 1', /^Smart\s+Dragon[\s-]*1\b/i],
      ['smart-dragon-2', 'Smart Dragon 2', /^Smart\s+Dragon[\s-]*2\b/i],
      ['smart-dragon-3', 'Smart Dragon 3', /^Smart\s+Dragon[\s-]*3\b/i],
      ['smart-dragon', 'Smart Dragon', /^Smart\s+Dragon\b/i],
    ],
  },
  {
    family: 'tianlong', familyName: 'Tianlong',
    members: [
      ['tianlong-2', 'Tianlong-2', /^Tianlong[\s-]*2\b/i],
      ['tianlong-3', 'Tianlong-3', /^Tianlong[\s-]*3\b/i],
      ['tianlong', 'Tianlong', /^Tianlong\b/i],
    ],
  },
  {
    family: 'hyperbola', familyName: 'Hyperbola',
    members: [
      ['hyperbola-1', 'Hyperbola-1', /^Hyperbola[\s-]*1\b/i],
      ['hyperbola-2', 'Hyperbola-2', /^Hyperbola[\s-]*2\b/i],
      ['hyperbola-3', 'Hyperbola-3', /^Hyperbola[\s-]*3\b/i],
      ['hyperbola', 'Hyperbola', /^Hyperbola\b/i],
    ],
  },
  {
    family: 'safir', familyName: 'Safir',
    members: [
      ['simorgh', 'Simorgh', /^Simorgh\b/i],
      ['safir', 'Safir', /^Safir\b/i],
    ],
  },
  {
    family: 'unha', familyName: 'Unha',
    members: [
      ['unha-3', 'Unha-3', /^Unha[\s-]*3\b/i],
      ['unha-2', 'Unha-2', /^Unha[\s-]*2\b/i],
      ['unha', 'Unha', /^Unha\b/i],
    ],
  },
  // test rockets and their successors: one family, as with Falcon
  {
    family: 'epsilon', familyName: 'Epsilon',
    members: [
      ['epsilon-s', 'Epsilon S', /^Epsilon[\s-]+S\b/i],
      ['epsilon', 'Epsilon', /^Epsilon\b/i],
    ],
  },
  {
    family: 'momo', familyName: 'MOMO',
    members: [
      ['momo-v0', 'MOMO v0', /^MOMO\s+v0\b/i],
      ['momo-v1', 'MOMO v1', /^MOMO\s+v1\b/i],
      ['momo', 'MOMO', /^MOMO\b/i],
    ],
  },
  {
    family: 'astra-rocket', familyName: 'Astra Rocket',
    members: [
      ['astra-rocket-3', 'Astra Rocket 3', /^(?:Astra\s+)?Rocket\s+3\b/i],
      ['astra-rocket-4', 'Astra Rocket 4', /^(?:Astra\s+)?Rocket\s+4\b/i],
    ],
  },
  {
    family: 'miura', familyName: 'Miura',
    members: [
      ['miura-1', 'Miura 1', /^Miura[\s-]*1\b/i],
      ['miura-5', 'Miura 5', /^Miura[\s-]*5\b/i],
    ],
  },
  {
    family: 'hanbit', familyName: 'HANBIT',
    members: [
      ['hanbit-tlv', 'HANBIT-TLV', /^HANBIT[\s-]*TLV\b/i],
      ['hanbit-nano', 'HANBIT-Nano', /^HANBIT[\s-]*Nano\b/i],
      ['hanbit', 'HANBIT', /^HANBIT\b/i],
    ],
  },
  {
    family: 'nuri', familyName: 'Nuri',
    members: [
      ['kslv-2-tlv', 'KSLV 2 TLV', /^KSLV[\s-]*(?:2|II)[\s-]*TLV\b/i],
      ['nuri', 'Nuri', /^(?:Nuri|KSLV[\s-]*(?:2|II))\b/i],
    ],
  },
  {
    family: 'terran', familyName: 'Terran',
    members: [
      ['terran-1', 'Terran 1', /^Terran\s+1\b/i],
      ['terran-r', 'Terran R', /^Terran\s+R\b/i],
    ],
  },
  {
    family: 'kaituozhe', familyName: 'Kaituozhe',
    members: [
      ['kaituozhe-1', 'Kaituozhe-1', /^Kaituozhe[\s-]*1\b/i],
      ['kaituozhe', 'Kaituozhe', /^Kaituozhe\b/i],
    ],
  },
];

/** Map any Launch Library rocket name to its { family, familyName, member, memberName }. Empty input returns null. */
export function familyOfRocket(name) {
  if (typeof name !== 'string') return null;
  const raw = name.trim();
  if (!raw) return null;
  // the same few hundred names are asked for again and again (every rocket in the halls against every launch): look each up once
  let hit = SEEN.get(raw);
  if (!hit) { hit = Object.freeze(findFamily(raw)); if (SEEN.size > 4000) SEEN.clear(); SEEN.set(raw, hit); }
  return hit;
}
const SEEN = new Map();
function findFamily(raw) {
  for (const fam of ROCKET_FAMILIES) {
    for (const [member, memberName, rx] of fam.members) {
      if (rx.test(raw)) return { family: fam.family, familyName: fam.familyName, member, memberName };
    }
  }
  const id = slug(raw) || raw;
  return { family: id, familyName: raw, member: id, memberName: raw };
}

const DONE_STATUS = new Set(['Success', 'Failure', 'Partial Failure']);
const ACTIVE_PAST_STATUS = new Set(['Hold', 'In Flight', 'Deployed']);
const PAST_GRACE_MS = 2 * 3600e3;

function toMs(t) {
  if (typeof t === 'number') {
    if (!Number.isFinite(t)) return NaN;
    return Math.abs(t) < 1e11 ? t * 1000 : t;
  }
  if (typeof t === 'string' && t) return Date.parse(t);
  return NaN;
}

/**
 * Map each member (`family\0member`) to its soonest active/upcoming launch.
 * Skips finished launches and launches more than 2 hours past T-0 unless Hold, In Flight, or Deployed.
 */
export function nextLaunchesByMember(launches, now = Date.now()) {
  const nowMs = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
  const nextByMember = new Map();
  for (const l of Array.isArray(launches) ? launches : []) {
    if (!l || typeof l !== 'object') continue;
    if (l.status && DONE_STATUS.has(l.status)) continue;
    const t = toMs(l.net);
    if (!Number.isFinite(t)) continue;
    const isPastActive = !!(l.status && ACTIVE_PAST_STATUS.has(l.status));
    const isRecentPast = nowMs - t < PAST_GRACE_MS;
    if (t < nowMs && !isPastActive && !isRecentPast) continue;
    const info = familyOfRocket(l.rocket);
    if (!info) continue;
    const key = info.family + '\0' + info.member;
    const prev = nextByMember.get(key);
    if (!prev || t < prev.t) nextByMember.set(key, { t, launch: l });
  }
  return nextByMember;
}

/** Return the soonest active/upcoming launch for a single member entry, or null. */
export function nextLaunchForMember(member, launches, now = Date.now()) {
  if (!member || typeof member !== 'object') return null;
  const info = familyOfRocket(member.name);
  const memberId = (typeof member.id === 'string' && member.id.trim()) ? member.id.trim() : (info ? info.member : '');
  if (!memberId && !info) return null;
  const byMember = nextLaunchesByMember(launches, now);
  if (info) {
    const hit = byMember.get(info.family + '\0' + info.member);
    if (hit) return hit.launch;
  }
  if (memberId) {
    for (const [k, v] of byMember) {
      if (k.endsWith('\0' + memberId)) return v.launch;
    }
  }
  return null;
}

// data written before a family was joined still lists its rockets apart: put them together here as well
function regroup(families) {
  const out = [];
  for (const f of Array.isArray(families) ? families : []) {
    if (!f || typeof f !== 'object' || !Array.isArray(f.members)) { out.push(f); continue; }
    const stay = [];
    for (const m of f.members) {
      const info = m && typeof m.name === 'string' ? familyOfRocket(m.name) : null;
      if (info && info.family !== f.id && KNOWN_FAMILY.has(info.family)) out.push({ id: info.family, name: info.familyName, co: f.co, members: [{ ...m, id: info.member, name: info.memberName }] });
      else stay.push(m);
    }
    if (stay.length || !f.members.length) out.push({ ...f, members: stay });
  }
  return out;
}
const KNOWN_FAMILY = new Set(ROCKET_FAMILIES.map(f => f.family));

/**
 * Order rocket families for Explore:
 *   1. Families with a firm or planned next launch first, soonest first (held / in-flight launches keep their place).
 *   2. Families with a rocket still to come that has no date yet.
 *   3. All other families by their last finished launch, newest first.
 * Each returned family carries `openOn`: the member id that flies next, or else the one that flew last.
 * Members (and families) with only planned launches are added with `n: 0`, without duplicates.
 */
export function orderFamilies(families, launches, now = Date.now()) {
  const nowMs = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
  const byFamily = new Map();

  for (const f of regroup(families)) {
    if (!f || typeof f !== 'object' || !f.id) continue;
    let entry = byFamily.get(f.id);
    if (!entry) {
      entry = {
        id: f.id,
        name: f.name || f.id,
        co: Array.isArray(f.co) ? [...new Set(f.co)] : [],
        memberMap: new Map(),
        nextT: Infinity,
        nextMember: null,
        plannedNextByMember: new Map(),
      };
      byFamily.set(f.id, entry);
    } else if (Array.isArray(f.co)) {
      for (const c of f.co) if (!entry.co.includes(c)) entry.co.push(c);
    }
    for (const m of Array.isArray(f.members) ? f.members : []) {
      if (!m || typeof m !== 'object' || !m.id || entry.memberMap.has(m.id)) continue;
      entry.memberMap.set(m.id, {
        ...m,
        names: Array.isArray(m.names) ? [...new Set(m.names)] : [],
      });
    }
  }

  for (const l of Array.isArray(launches) ? launches : []) {
    if (!l || typeof l !== 'object') continue;
    if (l.status && DONE_STATUS.has(l.status)) continue;
    const t = toMs(l.net);
    if (!Number.isFinite(t)) continue;
    const isPastActive = !!(l.status && ACTIVE_PAST_STATUS.has(l.status));
    const isRecentPast = nowMs - t < PAST_GRACE_MS;
    if (t < nowMs && !isPastActive && !isRecentPast) continue;
    const info = familyOfRocket(l.rocket);
    if (!info) continue;

    let entry = byFamily.get(info.family);
    if (!entry) {
      entry = {
        id: info.family,
        name: info.familyName,
        co: [],
        memberMap: new Map(),
        nextT: Infinity,
        nextMember: null,
        plannedNextByMember: new Map(),
      };
      byFamily.set(info.family, entry);
    }

    const rawName = String(l.rocket).trim();
    const existing = entry.memberMap.get(info.member);
    if (!existing) {
      entry.memberMap.set(info.member, {
        id: info.member,
        name: info.memberName,
        first: null,
        last: null,
        n: 0,
        names: rawName ? [rawName] : [],
      });
    } else if (existing.n === 0 && rawName && !existing.names.includes(rawName)) {
      existing.names.push(rawName);
    }

    const prevPlanned = entry.plannedNextByMember.get(info.member);
    if (prevPlanned === undefined || t < prevPlanned) entry.plannedNextByMember.set(info.member, t);

    if (t < entry.nextT) {
      entry.nextT = t;
      entry.nextMember = info.member;
    }
  }

  const rows = [];
  for (const entry of byFamily.values()) {
    const members = [...entry.memberMap.values()];
    const flown = members.filter(m => m.n > 0 || m.first != null);
    const plannedOnly = members.filter(m => !(m.n > 0 || m.first != null));
    plannedOnly.sort((a, b) => {
      const ta = entry.plannedNextByMember.get(a.id) ?? Infinity;
      const tb = entry.plannedNextByMember.get(b.id) ?? Infinity;
      return ta - tb || a.id.localeCompare(b.id);
    });
    const orderedMembers = [...flown, ...plannedOnly];

    let lastT = -Infinity;
    let lastMember = null;
    let totalN = 0;
    for (const m of orderedMembers) {
      totalN += typeof m.n === 'number' && Number.isFinite(m.n) ? m.n : 0;
      const lm = toMs(m.last);
      if (Number.isFinite(lm) && lm > lastT) {
        lastT = lm;
        lastMember = m.id;
      }
    }
    if (!lastMember && orderedMembers.length) lastMember = orderedMembers[orderedMembers.length - 1].id;

    rows.push({
      fam: {
        id: entry.id,
        name: entry.name,
        co: entry.co,
        members: orderedMembers,
        openOn: entry.nextMember ?? lastMember,
      },
      hasNext: Number.isFinite(entry.nextT),
      toCome: plannedOnly.length > 0,
      nextT: entry.nextT,
      lastT,
      totalN,
    });
  }

  rows.sort((a, b) => {
    if (a.hasNext !== b.hasNext) return a.hasNext ? -1 : 1;
    if (a.hasNext) {
      if (a.nextT !== b.nextT) return a.nextT - b.nextT;
      if (b.lastT !== a.lastT) return b.lastT - a.lastT;
      return a.fam.id.localeCompare(b.fam.id);
    }
    if (a.toCome !== b.toCome) return a.toCome ? -1 : 1;
    if (b.lastT !== a.lastT) return b.lastT - a.lastT;
    if (b.totalN !== a.totalN) return b.totalN - a.totalN;
    return a.fam.id.localeCompare(b.fam.id);
  });

  return rows.map(r => r.fam);
}
