// Pure presentation helper for an Explore rocket's detail panel: combines a member entry from
// rockets.json with the written catalogue, fleet.json, and live launches into { text, key, rows }.
// Nothing here touches the DOM or network.
// @ts-ignore plain JS shared with the data job
import { familyOfRocket, nextLaunchForMember } from './families.mjs';
import { companyIdOf, P } from './links.js';

/** Take up to the first two sentences of a written catalogue description, word for word. */
export function firstTwoSentences(text) {
  if (typeof text !== 'string') return '';
  const s = text.trim();
  if (!s) return '';
  const re = /[.!?]["”'’)\]]*(?=\s|$)/g;
  let m, count = 0;
  while ((m = re.exec(s)) !== null) {
    count++;
    if (count === 2) return s.slice(0, m.index + m[0].length).trim();
  }
  return s;
}

/** Format a mass in tonnes with one decimal, dropping a trailing .0. */
function formatTonnes(tonnes) {
  if (typeof tonnes !== 'number' || !Number.isFinite(tonnes) || tonnes <= 0) return null;
  const rounded = Math.round(tonnes * 10) / 10;
  if (rounded <= 0) return null;
  const s = rounded % 1 === 0 ? String(Math.round(rounded)) : rounded.toFixed(1);
  return `${s} t`;
}

/** Parse a "To low orbit" fact from catalog.js into formatted tonnes, or null. */
function leoFromCatalog(veh) {
  const fact = Array.isArray(veh?.facts) ? veh.facts.find(f => Array.isArray(f) && f[0] === 'To low orbit') : null;
  if (!fact) return null;
  const rawVal = String(fact[1] ?? '').trim();
  const unit = String(fact[2] ?? '').trim().toLowerCase();
  const m = rawVal.match(/(\d+(?:[.,]\d+)?)/);
  if (!m) return null;
  const n = Number(m[1].replace(',', ''));
  if (!Number.isFinite(n) || n <= 0) return null;
  return formatTonnes(unit.startsWith('kg') ? n / 1000 : n);
}

/** Extract only the numeric engine count (e.g. "9 + 1", "7") from a catalogue "Engines" fact. */
function enginesFromCatalog(veh) {
  const fact = Array.isArray(veh?.facts) ? veh.facts.find(f => Array.isArray(f) && f[0] === 'Engines') : null;
  if (!fact) return null;
  const val = String(fact[1] ?? '').trim();
  const m = val.match(/^\d+(?:\s*\+\s*\d+)*/);
  return m ? m[0].trim() : null;
}

/** Compare booster serial numbers naturally so the lower serial wins on a flight-count tie. */
function compareSerial(a, b) {
  return a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' }) || a.localeCompare(b);
}

/** Find a company entry in the catalogue by id, Launch Library regex, name, or aka. */
function findCompany(coId, makerName, companies) {
  const list = Array.isArray(companies) ? companies : [];
  if (coId) {
    const byId = list.find(c => c && typeof c === 'object' && c.id === coId);
    if (byId) return byId;
  }
  if (typeof makerName === 'string' && makerName.trim()) {
    const raw = makerName.trim();
    const norm = raw.toLowerCase();
    const cid = companyIdOf({ provider: raw });
    if (cid) {
      const byCid = list.find(c => c && typeof c === 'object' && c.id === cid);
      if (byCid) return byCid;
    }
    const byName = list.find(c => c && typeof c === 'object' && (
      (typeof c.name === 'string' && c.name.trim().toLowerCase() === norm) ||
      (Array.isArray(c.aka) && c.aka.some(a => typeof a === 'string' && a.trim().toLowerCase() === norm))
    ));
    if (byName) return byName;
  }
  return null;
}

/**
 * Build detail panel data for one rocket member from rockets.json.
 * Returns { text, key, rows } and never throws on missing or malformed inputs.
 */
export function rocketDetails(member, opts = {}) {
  const empty = { text: '', key: null, rows: [] };
  if (!member || typeof member !== 'object') return empty;

  const info = familyOfRocket(member.name);
  const memberId = (typeof member.id === 'string' && member.id.trim()) ? member.id.trim() : (info ? info.member : '');
  if (!memberId && !info) return empty;

  const { vehicles, companies, fleet, launches, now } = (opts && typeof opts === 'object') ? opts : {};
  const nowMs = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();

  const matchesMember = rk => {
    const fi = familyOfRocket(rk);
    return !!fi && (fi.member === memberId || (!!info && fi.member === info.member));
  };

  // Catalogue vehicle entry matched via familyOfRocket() only (skip family-overview pages)
  const veh = (Array.isArray(vehicles) ? vehicles : []).find(
    v => v && typeof v === 'object' && !v.family && matchesMember(v.name)
  ) || null;

  // 1. text: first two sentences of catalogue "about", word for word
  const text = veh ? firstTwoSentences(veh.about) : '';

  // 2. key: soonest active/upcoming launch (shared rule with hall.js), else its launches if flown, else null
  const nextLaunch = nextLaunchForMember(member, launches, nowMs);
  let key = null;
  if (nextLaunch && typeof nextLaunch.id === 'string' && nextLaunch.id) {
    key = { label: 'See the next launch', to: nextLaunch.id };
  } else if (typeof member.n === 'number' && Number.isFinite(member.n) && member.n > 0 && memberId) {
    key = { label: 'See its launches', to: memberId };
  }

  // Matching fleet configs, ordered most-flown first (tie-break exact member name)
  const memberName = typeof member.name === 'string' ? member.name.trim() : '';
  const cfgs = (Array.isArray(fleet?.configs) ? fleet.configs : [])
    .filter(c => c && typeof c === 'object' && matchesMember(c.name || c.full))
    .sort((a, b) => {
      const al = typeof a.launches === 'number' && Number.isFinite(a.launches) ? a.launches : -1;
      const bl = typeof b.launches === 'number' && Number.isFinite(b.launches) ? b.launches : -1;
      if (bl !== al) return bl - al;
      const ae = a.name === memberName ? 1 : 0;
      const be = b.name === memberName ? 1 : 0;
      return be - ae;
    });
  const primaryCfg = cfgs[0] || null;

  const rows = [];

  // Row 1: Most flown booster (higher flights wins; lower serial wins a tie)
  const boosters = (Array.isArray(fleet?.boosters) ? fleet.boosters : [])
    .filter(b => b && typeof b === 'object'
      && typeof b.serial === 'string' && b.serial.trim()
      && typeof b.flights === 'number' && Number.isFinite(b.flights) && b.flights > 0
      && matchesMember(b.config))
    .sort((a, b) => b.flights - a.flights || compareSerial(a.serial.trim(), b.serial.trim()));
  if (boosters.length) {
    const top = boosters[0];
    const serial = top.serial.trim();
    const n = Math.floor(top.flights);
    rows.push({
      label: 'Most flown booster',
      value: `${serial}, ${n.toLocaleString('en')} ${n === 1 ? 'flight' : 'flights'}`,
      to: P.booster(serial),
    });
  }

  // Row 2: Landings (summed across matching fleet configs; omitted when no attempts)
  let landings = 0, landAttempts = 0;
  for (const c of cfgs) {
    if (typeof c.landAttempts === 'number' && Number.isFinite(c.landAttempts) && c.landAttempts > 0) {
      landAttempts += c.landAttempts;
      if (typeof c.landings === 'number' && Number.isFinite(c.landings) && c.landings >= 0) landings += c.landings;
    }
  }
  if (landAttempts > 0) {
    rows.push({
      label: 'Landings',
      value: `${Math.floor(landings).toLocaleString('en')} of ${Math.floor(landAttempts).toLocaleString('en')}`,
      to: null,
    });
  }

  // Row 3: Without a failure (when streak >= 2)
  const streakCfg = primaryCfg && typeof primaryCfg.streak === 'number' && Number.isFinite(primaryCfg.streak)
    ? primaryCfg
    : cfgs.find(c => typeof c.streak === 'number' && Number.isFinite(c.streak));
  if (streakCfg && streakCfg.streak >= 2) {
    rows.push({
      label: 'Without a failure',
      value: `${Math.floor(streakCfg.streak).toLocaleString('en')} in a row`,
      to: null,
    });
  }

  // Row 4: To low orbit (fleet figure in kg first, else catalogue facts)
  const leoCfg = cfgs.find(c => typeof c.leo === 'number' && Number.isFinite(c.leo) && c.leo > 0);
  const leoVal = leoCfg ? formatTonnes(leoCfg.leo / 1000) : leoFromCatalog(veh);
  if (leoVal) {
    rows.push({ label: 'To low orbit', value: leoVal, to: null });
  }

  // Row 5: Engines (number only, from catalogue facts)
  const engVal = enginesFromCatalog(veh);
  if (engVal) {
    rows.push({ label: 'Engines', value: engVal, to: null });
  }

  // Row 6: Made by (catalogue name first, else Launch Library maker; to = company/<id> if page exists)
  const makerFromFleet = cfgs.find(c => typeof c.maker === 'string' && c.maker.trim())?.maker.trim() || '';
  const co = findCompany(veh?.co, makerFromFleet, companies);
  if (co && typeof co.name === 'string' && co.name.trim()) {
    rows.push({
      label: 'Made by',
      value: co.name.trim(),
      to: co.id ? `company/${co.id}` : null,
    });
  } else if (makerFromFleet) {
    const cid = companyIdOf({ provider: makerFromFleet });
    const hasLaunchPage = !!cid && Array.isArray(launches) && launches.some(l => l && companyIdOf(l) === cid);
    rows.push({
      label: 'Made by',
      value: makerFromFleet,
      to: hasLaunchPage ? `company/${cid}` : null,
    });
  }

  return { text, key, rows };
}
