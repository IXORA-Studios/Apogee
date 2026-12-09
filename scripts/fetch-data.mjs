#!/usr/bin/env node
// Builds Apogee's data files into public/data/ before each deploy.
//   sats.json      every active satellite's orbit (CelesTrak GP, OMM), packed small
//   launches.json  the next launches (Launch Library 2)
// CelesTrak asks for at most one download per update cycle (about 2 hours), and Launch Library
// allows 15 calls an hour without a key, so this runs only in the scheduled deploy, never in a browser.
// `node scripts/fetch-data.mjs --fixture` writes made-up but realistic data for working offline.
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';

const OUT = new URL('../public/data/', import.meta.url);
mkdirSync(OUT, { recursive: true });
const UA = { 'User-Agent': 'Apogee by IXORA (github.com/IXORA-Studios/Apogee)' };

// Groups, in the order the app colours and lists them. First match on the name wins.
const GROUPS = [
  ['stations', /^(ISS \(ZARYA\)|CSS \(TIANHE\)|TIANGONG|ISS \(NAUKA\))/],
  ['starlink', /^STARLINK/],
  ['oneweb', /^ONEWEB/],
  ['kuiper', /^KUIPER/],
  ['gps', /^(NAVSTAR|GPS )/],
  ['galileo', /^GSAT\d|^GALILEO/],
  ['glonass', /^COSMOS.*\(GLONASS|^GLONASS/],
  ['beidou', /^BEIDOU/],
  ['science', /^(HST|HUBBLE|JWST|CHANDRA|SWIFT|FERMI|TESS|NUSTAR|XMM)/],
  ['other', /./],
];
const groupOf = n => GROUPS.findIndex(([, re]) => re.test(n));
const r = (x, d) => Number(Number(x).toFixed(d));

function packSats(omm) {
  const rows = [];
  for (const o of omm) {
    const name = String(o.OBJECT_NAME || '').trim();
    if (!name || !o.EPOCH) continue;
    rows.push([
      Number(o.NORAD_CAT_ID), name, String(o.OBJECT_ID || ''),
      Math.round(Date.parse(o.EPOCH + (o.EPOCH.endsWith('Z') ? '' : 'Z')) / 1000),
      r(o.MEAN_MOTION, 8), r(o.ECCENTRICITY, 7), r(o.INCLINATION, 4), r(o.RA_OF_ASC_NODE, 4),
      r(o.ARG_OF_PERICENTER, 4), r(o.MEAN_ANOMALY, 4), Number(o.BSTAR) || 0,
      Number(o.MEAN_MOTION_DOT) || 0, Number(o.MEAN_MOTION_DDOT) || 0, groupOf(name),
    ]);
  }
  rows.sort((a, b) => a[13] - b[13] || a[0] - b[0]);
  return {
    v: 1, at: new Date().toISOString(), src: 'CelesTrak GP (active)',
    groups: GROUPS.map(g => g[0]),
    cols: ['norad', 'name', 'cospar', 'epoch', 'mm', 'ecc', 'inc', 'raan', 'argp', 'ma', 'bstar', 'ndot', 'nddot', 'group'],
    sats: rows,
  };
}

function packLaunches(ll) {
  const pick = l => ({
    id: l.id, name: l.name, net: l.net, prec: l.net_precision?.abbrev ?? null,
    winStart: l.window_start, winEnd: l.window_end,
    status: l.status?.abbrev ?? null, statusName: l.status?.name ?? null,
    provider: l.launch_service_provider?.name ?? null,
    rocket: l.rocket?.configuration?.name ?? null,
    mission: l.mission?.name ?? null, missionType: l.mission?.type ?? null, orbit: l.mission?.orbit?.abbrev ?? null,
    pad: l.pad?.name ?? null, site: l.pad?.location?.name ?? null, tz: l.pad?.location?.timezone_name ?? null,
    lat: Number(l.pad?.latitude) || null, lon: Number(l.pad?.longitude) || null,
    live: !!l.webcast_live, image: l.image?.thumbnail_url ?? (typeof l.image === 'string' ? l.image : null),
  });
  return { v: 1, at: new Date().toISOString(), src: 'Launch Library 2 (The Space Devs)', launches: (ll.results || []).map(pick) };
}

async function getJSON(url) {
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return res.json();
}

// Keep the last good file when a source refuses or fails, so a deploy never ships empty data.
async function build(file, url, pack) {
  try {
    const data = pack(await getJSON(url));
    writeFileSync(new URL(file, OUT), JSON.stringify(data));
    console.log(`${file}: ok`);
  } catch (e) {
    console.warn(`${file}: ${e.message}${existsSync(new URL(file, OUT)) ? ' (kept the last file)' : ''}`);
  }
}

function fixture() {
  // Walker shells shaped like the real constellations, plus a few named craft; epochs are now.
  const now = Date.now() / 1000, omm = [];
  const mm = altKm => 86400 / (2 * Math.PI * Math.sqrt((6378.137 + altKm) ** 3 / 398600.4418));
  const add = (name, alt, inc, raan, ma, id) => omm.push({ OBJECT_NAME: name, OBJECT_ID: id || '2026-001A', NORAD_CAT_ID: 40000 + omm.length, EPOCH: new Date(now * 1000).toISOString().replace('Z', ''), MEAN_MOTION: mm(alt), ECCENTRICITY: 0.0001, INCLINATION: inc, RA_OF_ASC_NODE: raan, ARG_OF_PERICENTER: 0, MEAN_ANOMALY: ma, BSTAR: 0.0001, MEAN_MOTION_DOT: 0, MEAN_MOTION_DDOT: 0 });
  add('ISS (ZARYA)', 418, 51.64, 120, 10, '1998-067A'); add('CSS (TIANHE)', 385, 41.47, 300, 200, '2021-035A'); add('HST', 515, 28.47, 40, 90, '1990-037B');
  const shell = (pre, n, planes, alt, inc) => { for (let p = 0; p < planes; p++) for (let q = 0; q < n / planes; q++) add(`${pre}-${omm.length}`, alt, inc, (p / planes) * 360, (q / (n / planes)) * 360 + p * 7); };
  shell('STARLINK', 4400, 72, 550, 53); shell('STARLINK', 3100, 28, 530, 43); shell('STARLINK', 1300, 18, 360, 97.6); shell('STARLINK', 600, 36, 570, 70);
  shell('ONEWEB', 630, 18, 1200, 87.9); shell('KUIPER', 300, 10, 630, 51.9);
  shell('NAVSTAR', 31, 6, 20200, 55); shell('GSAT0', 28, 3, 23222, 56); shell('BEIDOU', 30, 3, 21500, 55);
  shell('OBJECT', 2400, 60, 700, 98);
  writeFileSync(new URL('sats.json', OUT), JSON.stringify(packSats(omm)));
  const t = d => new Date(Date.now() + d * 3600e3).toISOString();
  writeFileSync(new URL('launches.json', OUT), JSON.stringify({ v: 1, at: new Date().toISOString(), src: 'fixture', launches: [
    { id: 'f1', name: 'Starship | Flight 15', net: t(51), prec: 'HR', status: 'TBC', statusName: 'To Be Confirmed', provider: 'SpaceX', rocket: 'Starship', mission: 'Flight 15', missionType: 'Test Flight', orbit: 'Sub', pad: 'Orbital Launch Pad B', site: 'Starbase, TX, USA', tz: 'America/Chicago', lat: 25.996, lon: -97.154, live: false },
    { id: 'f2', name: 'Falcon 9 Block 5 | Starlink Group 10-30', net: t(70), prec: 'SEC', status: 'Go', statusName: 'Go for Launch', provider: 'SpaceX', rocket: 'Falcon 9', mission: 'Starlink Group 10-30', missionType: 'Communications', orbit: 'LEO', pad: 'SLC-40', site: 'Cape Canaveral, FL, USA', tz: 'America/New_York', lat: 28.562, lon: -80.577, live: false },
    { id: 'f3', name: 'Electron | Rideshare', net: t(125), prec: 'MIN', status: 'Go', statusName: 'Go for Launch', provider: 'Rocket Lab', rocket: 'Electron', mission: 'Rideshare', missionType: 'Communications', orbit: 'SSO', pad: 'LC-1B', site: 'Māhia Peninsula, New Zealand', tz: 'Pacific/Auckland', lat: -39.26, lon: 177.86, live: false },
  ] }));
  console.log(`fixture: ${omm.length} satellites`);
}

if (process.argv.includes('--fixture')) fixture();
else {
  await build('sats.json', 'https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=json', packSats);
  await build('launches.json', 'https://ll.thespacedevs.com/2.3.0/launches/upcoming/?limit=30&mode=normal', packLaunches);
}
