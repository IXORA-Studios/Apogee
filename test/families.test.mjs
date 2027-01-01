// Rocket families, member grouping, rockets.json generation, and Explore family ordering.
import { describe, it, expect, vi } from 'vitest';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { familyOfRocket, orderFamilies } from '../src/explore/families.mjs';
import { writeRockets, fetchFleet, fetchStations, fetchRocketSizes, readTried, recentCalls, recordCall, runScheduled } from '../scripts/fetch-data.mjs';

const tmpDir = () => {
  const p = mkdtempSync(join(tmpdir(), 'apogee-rockets-'));
  return { p, url: pathToFileURL(p + '/') };
};

describe('familyOfRocket', () => {
  it('maps every required rocket name to the right family and member', () => {
    const cases = [
      ['Falcon 9 Block 5',          { family: 'falcon',          familyName: 'Falcon',          member: 'falcon-9',        memberName: 'Falcon 9' }],
      ['Falcon 9 v1.1',             { family: 'falcon',          familyName: 'Falcon',          member: 'falcon-9',        memberName: 'Falcon 9' }],
      ['Long March 3B/E',           { family: 'long-march',      familyName: 'Long March',      member: 'long-march-3b',   memberName: 'Long March 3B' }],
      ['Long March 3B/YZ-1',        { family: 'long-march',      familyName: 'Long March',      member: 'long-march-3b',   memberName: 'Long March 3B' }],
      ['Long March 2F/G',           { family: 'long-march',      familyName: 'Long March',      member: 'long-march-2f',   memberName: 'Long March 2F' }],
      ['Long March 8 (Core Only)',  { family: 'long-march',      familyName: 'Long March',      member: 'long-march-8',    memberName: 'Long March 8' }],
      ['Soyuz 2.1b/Fregat-M',       { family: 'soyuz',           familyName: 'Soyuz',           member: 'soyuz-2-1b',      memberName: 'Soyuz 2.1b' }],
      ['Soyuz STB',                 { family: 'soyuz',           familyName: 'Soyuz',           member: 'soyuz-2-1b',      memberName: 'Soyuz 2.1b' }],
      ['Soyuz-5',                   { family: 'soyuz-5',         familyName: 'Soyuz-5',         member: 'soyuz-5',         memberName: 'Soyuz-5' }],
      ['Ariane 44LP',               { family: 'ariane',          familyName: 'Ariane',          member: 'ariane-4',        memberName: 'Ariane 4' }],
      ['Ariane 62',                 { family: 'ariane',          familyName: 'Ariane',          member: 'ariane-6',        memberName: 'Ariane 6' }],
      ['Atlas V N22',               { family: 'atlas',           familyName: 'Atlas',           member: 'atlas-v',         memberName: 'Atlas V' }],
      ['Delta IV M+(4,2)',          { family: 'delta',           familyName: 'Delta',           member: 'delta-iv',        memberName: 'Delta IV' }],
      ['Delta IV Heavy',            { family: 'delta',           familyName: 'Delta',           member: 'delta-iv-heavy',  memberName: 'Delta IV Heavy' }],
      ['LVM-3 (GSLV Mk III)',       { family: 'gslv',            familyName: 'GSLV',            member: 'lvm3',            memberName: 'LVM3' }],
      ['GSLV Mk II',                { family: 'gslv',            familyName: 'GSLV',            member: 'gslv',            memberName: 'GSLV' }],
      ['H3-22',                     { family: 'h-series',        familyName: 'H series',        member: 'h3',              memberName: 'H3' }],
      ['Vulcan VC4S',               { family: 'vulcan',          familyName: 'Vulcan',          member: 'vulcan',          memberName: 'Vulcan' }],
      ['Firefly Alpha',             { family: 'alpha',           familyName: 'Alpha',           member: 'alpha',           memberName: 'Alpha' }],
      ['Space Launch System (SLS)', { family: 'sls',             familyName: 'SLS',             member: 'sls',             memberName: 'SLS' }],
      ['Simorgh',                   { family: 'safir',           familyName: 'Safir',           member: 'simorgh',         memberName: 'Simorgh' }],
      ['Some New Rocket',           { family: 'some-new-rocket', familyName: 'Some New Rocket', member: 'some-new-rocket', memberName: 'Some New Rocket' }],
    ];
    for (const [input, expected] of cases) {
      expect(familyOfRocket(input), input).toEqual(expected);
    }
  });

  it('covers the other documented families and upper-stage variants', () => {
    expect(familyOfRocket('Falcon 1').member).toBe('falcon-1');
    expect(familyOfRocket('Falcon Heavy').member).toBe('falcon-heavy');
    expect(familyOfRocket('Starship Prototype')).toEqual({ family: 'starship', familyName: 'Starship', member: 'starship-prototypes', memberName: 'Starship prototypes' });
    expect(familyOfRocket('Starship')).toEqual({ family: 'starship', familyName: 'Starship', member: 'starship', memberName: 'Starship' });
    expect(familyOfRocket('Long March 2C/SM').member).toBe('long-march-2c');
    expect(familyOfRocket('Long March 5B/YZ-2').member).toBe('long-march-5b');
    expect(familyOfRocket('Long March 5/YZ-2').member).toBe('long-march-5');
    expect(familyOfRocket('Long March 10B').member).toBe('long-march-10b');
    expect(familyOfRocket('Long March 12B').member).toBe('long-march-12b');
    expect(familyOfRocket('Soyuz STA').member).toBe('soyuz-2-1a');
    expect(familyOfRocket('Soyuz 2.1a/Volga').member).toBe('soyuz-2-1a');
    expect(familyOfRocket('Soyuz-U-PVB').member).toBe('soyuz-u');
    expect(familyOfRocket('Soyuz-FG').member).toBe('soyuz-fg');
    expect(familyOfRocket('Soyuz 2.1v').member).toBe('soyuz-2-1v');
    expect(familyOfRocket('Molniya-M')).toEqual({ family: 'soyuz', familyName: 'Soyuz', member: 'molniya-m', memberName: 'Molniya-M' });
    expect(familyOfRocket('Ariane 64').member).toBe('ariane-6');
    expect(familyOfRocket('Ariane 5 ECA+').member).toBe('ariane-5');
    expect(familyOfRocket('Vega-C')).toEqual({ family: 'vega', familyName: 'Vega', member: 'vega-c', memberName: 'Vega C' });
    expect(familyOfRocket('Vega').member).toBe('vega');
    expect(familyOfRocket('Atlas IIAS').member).toBe('atlas-ii');
    expect(familyOfRocket('Atlas IIIB').member).toBe('atlas-iii');
    expect(familyOfRocket('Titan 402B IUS').member).toBe('titan-iv');
    expect(familyOfRocket('Titan II SLV').member).toBe('titan-ii');
    expect(familyOfRocket('Proton-K/DM-2M').member).toBe('proton-k');
    expect(familyOfRocket('Proton-M Briz-M').member).toBe('proton-m');
    expect(familyOfRocket('Angara-1.2pp').member).toBe('angara-1-2');
    expect(familyOfRocket('Angara A5/Briz-M').member).toBe('angara-a5');
    expect(familyOfRocket('Zenit 2M').member).toBe('zenit-2');
    expect(familyOfRocket('Zenit 3F').member).toBe('zenit-3');
    expect(familyOfRocket('Tsiklon-3').member).toBe('tsiklon-3');
    expect(familyOfRocket('Antares 230+').member).toBe('antares-230');
    expect(familyOfRocket('Minotaur-C 3210').member).toBe('minotaur-c');
    expect(familyOfRocket('Minotaur IV').member).toBe('minotaur-iv');
    expect(familyOfRocket('Pegasus XL')).toEqual({ family: 'pegasus', familyName: 'Pegasus', member: 'pegasus', memberName: 'Pegasus' });
    expect(familyOfRocket('PSLV-XL')).toEqual({ family: 'pslv', familyName: 'PSLV', member: 'pslv', memberName: 'PSLV' });
    expect(familyOfRocket('H-IIA')).toEqual({ family: 'h-series', familyName: 'H series', member: 'h-iia', memberName: 'H-IIA' });
    expect(familyOfRocket('H-IIB').member).toBe('h-iib');
    expect(familyOfRocket('New Glenn').member).toBe('new-glenn');
    expect(familyOfRocket('New Shepard').member).toBe('new-shepard');
    expect(familyOfRocket('Electron').member).toBe('electron');
    expect(familyOfRocket('Space Shuttle').member).toBe('space-shuttle');
    expect(familyOfRocket('Zhuque-2E Block 2').member).toBe('zhuque-2');
    expect(familyOfRocket('Kuaizhou 1A').member).toBe('kuaizhou-1a');
    expect(familyOfRocket('Kuaizhou 11').member).toBe('kuaizhou-11');
    expect(familyOfRocket('Ceres-1S').member).toBe('ceres-1');
    expect(familyOfRocket('Kinetica-1').member).toBe('kinetica-1');
    expect(familyOfRocket('Smart Dragon 3').member).toBe('smart-dragon-3');
    expect(familyOfRocket('Tianlong-3').member).toBe('tianlong-3');
    expect(familyOfRocket('Hyperbola-1').member).toBe('hyperbola-1');
    expect(familyOfRocket('Safir 1B')).toEqual({ family: 'safir', familyName: 'Safir', member: 'safir', memberName: 'Safir' });
    expect(familyOfRocket('Unha-3').member).toBe('unha-3');
  });

  it('returns null for empty or non-string input and never throws', () => {
    for (const bad of ['', '   ', null, undefined, 42, {}, []]) {
      expect(familyOfRocket(bad)).toBeNull();
    }
  });
});

describe('writeRockets', () => {
  const row = (id, iso, rocket) => [id, Math.round(Date.parse(iso) / 1000), 'Mission', rocket, 'Pad', 28.5, -80.5, 'LEO', 'S', -1, '', '', 'Site'];

  it('builds rockets.json from archive files with zero network calls, members oldest-first, heights only from fleet.json, and launch totals matching the archive', () => {
    const { p, url } = tmpDir();
    const origFetch = globalThis.fetch;
    globalThis.fetch = () => { throw new Error('network forbidden'); };
    try {
      mkdirSync(join(p, 'archive'), { recursive: true });
      const spacex = {
        v: 1, co: 'spacex', tl: [],
        L: [
          row('fh-1', '2024-10-14T16:06:00Z', 'Falcon Heavy'),
          row('f9-2', '2026-03-01T12:00:00Z', 'Falcon 9 Block 5'),
          row('f9-1', '2013-09-29T16:00:00Z', 'Falcon 9 v1.1'),
          row('f1-1', '2008-09-28T23:15:00Z', 'Falcon 1'),
        ],
      };
      const casc = {
        v: 1, co: 'casc', tl: [],
        L: [
          row('lm-3', '2026-02-10T04:00:00Z', 'Long March 3B/YZ-1'),
          row('lm-2', '2025-05-01T00:00:00Z', 'Long March 3B/E'),
          row('lm-1', '2024-01-15T10:00:00Z', 'Long March 8 (Core Only)'),
        ],
      };
      const arianespace = {
        v: 1, co: 'arianespace', tl: [],
        L: [
          row('ar-2', '2025-08-01T12:00:00Z', 'Ariane 62'),
          row('ar-1', '2001-03-08T22:51:00Z', 'Ariane 44LP'),
        ],
      };
      writeFileSync(join(p, 'archive', 'spacex.json'), JSON.stringify(spacex));
      writeFileSync(join(p, 'archive', 'casc.json'), JSON.stringify(casc));
      writeFileSync(join(p, 'archive', 'arianespace.json'), JSON.stringify(arianespace));
      writeFileSync(join(p, 'archive', 'index.json'), JSON.stringify({
        v: 1, at: '2026-04-01T00:00:00Z', cursor: null, done: true, pageAt: null,
        cos: { spacex: { n: 4 }, casc: { n: 3 }, arianespace: { n: 2 } },
      }));
      writeFileSync(join(p, 'fleet.json'), JSON.stringify({
        v: 1, at: '2026-04-01T00:00:00Z',
        boosters: [],
        configs: [
          { name: 'Falcon 9', full: 'Falcon 9 Block 5', height: 70, launches: 400 },
          { name: 'Ariane 62', full: 'Ariane 62', height: 63, launches: 4 },
          { name: 'Long March 3B/E', full: 'Long March 3B/E', height: 56.3, launches: 80 },
          { name: 'Long March 8 (Core Only)', full: 'Long March 8 (Core Only)', height: null, launches: 1 },
        ],
      }));

      const out = writeRockets({ outDir: url });
      expect(out).not.toBeNull();
      const disk = JSON.parse(readFileSync(join(p, 'rockets.json'), 'utf8'));
      expect(disk).toEqual(out);
      expect(disk.v).toBe(1);
      expect(disk.at).toBe('2026-04-01T00:00:00Z');

      // Total launches across all members === total launches in archive
      const archiveTotal = spacex.L.length + casc.L.length + arianespace.L.length;
      const memberTotal = disk.families.reduce((s, f) => s + f.members.reduce((ms, m) => ms + m.n, 0), 0);
      expect(memberTotal).toBe(archiveTotal);

      // Falcon: oldest first flight to newest (Falcon 1 -> Falcon 9 -> Falcon Heavy)
      const falcon = disk.families.find(f => f.id === 'falcon');
      expect(falcon.co).toEqual(['spacex']);
      expect(falcon.members.map(m => m.id)).toEqual(['falcon-1', 'falcon-9', 'falcon-heavy']);
      expect(falcon.members[0]).toEqual({ id: 'falcon-1', name: 'Falcon 1', first: 2008, last: '2008-09-28T23:15:00Z', n: 1, names: ['Falcon 1'] });
      expect('h' in falcon.members[0]).toBe(false);
      expect(falcon.members[1]).toEqual({
        id: 'falcon-9', name: 'Falcon 9', first: 2013, last: '2026-03-01T12:00:00Z', n: 2,
        names: ['Falcon 9 Block 5', 'Falcon 9 v1.1'], h: 70,
      });

      // Long March: 8 (2024) before 3B (2025); 3B has height 56.3, 8 omits h
      const lm = disk.families.find(f => f.id === 'long-march');
      expect(lm.members.map(m => m.id)).toEqual(['long-march-8', 'long-march-3b']);
      expect(lm.members[0].h).toBeUndefined();
      expect(lm.members[1].h).toBe(56.3);
      expect(lm.members[1].names).toEqual(['Long March 3B/E', 'Long March 3B/YZ-1']);
    } finally {
      globalThis.fetch = origFetch;
      rmSync(p, { recursive: true, force: true });
    }
  });

  it('writes nothing and warns when the archive is missing', () => {
    const { p, url } = tmpDir();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const out = writeRockets({ outDir: url });
      expect(out).toBeNull();
      expect(existsSync(join(p, 'rockets.json'))).toBe(false);
      expect(warn).toHaveBeenCalled();
    } finally {
      warn.mockRestore();
      rmSync(p, { recursive: true, force: true });
    }
  });

  it('keeps the last good rockets.json and warns when an archive file is unreadable', () => {
    const { p, url } = tmpDir();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const prev = JSON.stringify({ v: 1, at: '2026-01-01T00:00:00Z', families: [{ id: 'falcon', name: 'Falcon', co: ['spacex'], members: [] }] });
      writeFileSync(join(p, 'rockets.json'), prev);
      mkdirSync(join(p, 'archive'), { recursive: true });
      writeFileSync(join(p, 'archive', 'index.json'), JSON.stringify({ v: 1, at: '2026-04-01T00:00:00Z', cos: { spacex: { n: 1 }, broken: { n: 1 } } }));
      writeFileSync(join(p, 'archive', 'spacex.json'), JSON.stringify({ v: 1, co: 'spacex', tl: [], L: [row('a', '2026-01-01T00:00:00Z', 'Falcon 9')] }));
      writeFileSync(join(p, 'archive', 'broken.json'), '{not json');

      const out = writeRockets({ outDir: url });
      expect(out).toBeNull();
      expect(readFileSync(join(p, 'rockets.json'), 'utf8')).toBe(prev);
      expect(warn).toHaveBeenCalled();
    } finally {
      warn.mockRestore();
      rmSync(p, { recursive: true, force: true });
    }
  });
});

describe('orderFamilies', () => {
  const NOW = Date.parse('2026-05-10T12:00:00Z');
  const iso = h => new Date(NOW + h * 3600e3).toISOString().replace(/\.000Z$/, 'Z');

  const sampleFamilies = [
    {
      id: 'ariane', name: 'Ariane', co: ['arianespace'],
      members: [
        { id: 'ariane-5', name: 'Ariane 5', first: 2000, last: '2023-07-05T22:00:00Z', n: 113, names: ['Ariane 5 ECA'] },
        { id: 'ariane-6', name: 'Ariane 6', first: 2024, last: '2026-04-20T12:00:00Z', n: 6, names: ['Ariane 62'] },
      ],
    },
    {
      id: 'falcon', name: 'Falcon', co: ['spacex'],
      members: [
        { id: 'falcon-9', name: 'Falcon 9', first: 2010, last: '2026-05-09T12:00:00Z', n: 700, names: ['Falcon 9'] },
        { id: 'falcon-heavy', name: 'Falcon Heavy', first: 2018, last: '2025-10-01T12:00:00Z', n: 14, names: ['Falcon Heavy'] },
      ],
    },
    {
      id: 'electron', name: 'Electron', co: ['rocket-lab'],
      members: [
        { id: 'electron', name: 'Electron', first: 2017, last: '2026-05-01T12:00:00Z', n: 100, names: ['Electron'] },
      ],
    },
    {
      id: 'long-march', name: 'Long March', co: ['casc'],
      members: [
        { id: 'long-march-2d', name: 'Long March 2D', first: 2003, last: '2026-05-05T12:00:00Z', n: 100, names: ['Long March 2D'] },
        { id: 'long-march-4b', name: 'Long March 4B', first: 2000, last: '2026-04-10T12:00:00Z', n: 59, names: ['Long March 4B'] },
      ],
    },
  ];

  it('orders a launch tomorrow ahead of one next week, then remaining families by last launch newest first', () => {
    const launches = [
      { id: '1', rocket: 'Electron', net: iso(7 * 24), status: 'Go' },
      { id: '2', rocket: 'Falcon Heavy', net: iso(24), status: 'TBC' },
    ];
    const res = orderFamilies(sampleFamilies, launches, NOW);
    expect(res.map(f => f.id)).toEqual(['falcon', 'electron', 'long-march', 'ariane']);
    expect(res[0].openOn).toBe('falcon-heavy'); // flies next, even though Falcon 9 flew more recently
    expect(res[1].openOn).toBe('electron');
    expect(res[2].openOn).toBe('long-march-2d'); // flew last
    expect(res[3].openOn).toBe('ariane-6'); // flew last
  });

  it('keeps a held launch in its place even after its T-0 has passed', () => {
    const launches = [
      { id: '1', rocket: 'Long March 4B', net: iso(-0.5), status: 'Hold' },
      { id: '2', rocket: 'Falcon 9 Block 5', net: iso(24), status: 'Go' },
      { id: '3', rocket: 'Electron', net: iso(48), status: 'Hold' },
      { id: '4', rocket: 'Ariane 64', net: iso(72), status: 'TBD' },
    ];
    const res = orderFamilies(sampleFamilies, launches, NOW);
    expect(res.map(f => f.id)).toEqual(['long-march', 'falcon', 'electron', 'ariane']);
    expect(res[0].openOn).toBe('long-march-4b');
    expect(res[2].openOn).toBe('electron');
  });

  it('still produces a deterministic order with no launches at all', () => {
    const res = orderFamilies(sampleFamilies, [], NOW);
    expect(res.map(f => f.id)).toEqual(['falcon', 'long-march', 'electron', 'ariane']);
    expect(res.map(f => f.openOn)).toEqual(['falcon-9', 'long-march-2d', 'electron', 'ariane-6']);
  });

  it('adds planned-only members and families with n 0 and never duplicates them', () => {
    const launches = [
      { id: '1', rocket: 'Long March 10A', net: iso(12), status: 'TBD' },
      { id: '2', rocket: 'Long March 10A', net: iso(200), status: 'TBD' },
      { id: '3', rocket: 'Terran R', net: iso(36), status: 'TBD' },
      { id: '4', rocket: 'Terran R', net: iso(90), status: 'TBD' },
      { id: '5', rocket: 'Falcon 9 Block 5', net: iso(-10), status: 'Success' }, // finished, must not count as next
    ];
    const res = orderFamilies(sampleFamilies, launches, NOW);
    expect(res.map(f => f.id)).toEqual(['long-march', 'terran', 'falcon', 'electron', 'ariane']);

    const lm = res.find(f => f.id === 'long-march');
    expect(lm.openOn).toBe('long-march-10a');
    expect(lm.members.map(m => m.id)).toEqual(['long-march-2d', 'long-march-4b', 'long-march-10a']);
    expect(lm.members[2]).toEqual({ id: 'long-march-10a', name: 'Long March 10A', first: null, last: null, n: 0, names: ['Long March 10A'] });

    const tr = res.find(f => f.id === 'terran');
    expect(tr.openOn).toBe('terran-r');
    expect(tr.members).toEqual([{ id: 'terran-r', name: 'Terran R', first: null, last: null, n: 0, names: ['Terran R'] }]);

    // Input was not mutated
    expect(sampleFamilies.find(f => f.id === 'long-march').members).toHaveLength(2);
  });

  it('keeps a Go/TBC/TBD launch within 2 hours past T-0 in first place, drops it after 2 hours, and leaves Hold/In Flight/finished unchanged', () => {
    const launches5m = [
      { id: '1', rocket: 'Ariane 62', net: iso(-5 / 60), status: 'Go' },
      { id: '2', rocket: 'Falcon 9 Block 5', net: iso(24), status: 'Go' },
    ];
    const res5m = orderFamilies(sampleFamilies, launches5m, NOW);
    expect(res5m.map(f => f.id)).toEqual(['ariane', 'falcon', 'long-march', 'electron']);
    expect(res5m[0].openOn).toBe('ariane-6');

    const launches3h = [
      { id: '1', rocket: 'Ariane 62', net: iso(-3), status: 'Go' },
      { id: '2', rocket: 'Falcon 9 Block 5', net: iso(24), status: 'Go' },
    ];
    const res3h = orderFamilies(sampleFamilies, launches3h, NOW);
    expect(res3h.map(f => f.id)).toEqual(['falcon', 'long-march', 'electron', 'ariane']);

    // TBC and TBD also stay within 2 h past T-0; finished (Success) 5 min past does not; Hold 3 h past still keeps its place
    const mixed = [
      { id: 'a', rocket: 'Electron', net: iso(-1), status: 'TBC' },
      { id: 'b', rocket: 'Long March 4B', net: iso(-3), status: 'Hold' },
      { id: 'c', rocket: 'Ariane 62', net: iso(-5 / 60), status: 'Success' },
      { id: 'd', rocket: 'Falcon 9 Block 5', net: iso(24), status: 'Go' },
    ];
    const resMixed = orderFamilies(sampleFamilies, mixed, NOW);
    expect(resMixed.map(f => f.id)).toEqual(['long-march', 'electron', 'falcon', 'ariane']);
    expect(resMixed[0].openOn).toBe('long-march-4b');
    expect(resMixed[1].openOn).toBe('electron');
  });
});

describe('fetchFleet, fetchRocketSizes, and retired heights in writeRockets', () => {
  const mkCfg = (name, length, diameter = 3.7, active = true) => ({
    name, full_name: name, length, diameter, active, total_launch_count: 10, successful_launches: 10,
  });
  const row = (id, iso, rocket) => [id, Math.round(Date.parse(iso) / 1000), 'Mission', rocket, 'Pad', 28.5, -80.5, 'LEO', 'S', -1, '', '', 'Site'];

  it('fetches 161 active rockets across two pages into fleet.json, warns if count > 200 without looping', async () => {
    const { p, url } = tmpDir();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const page1 = Array.from({ length: 100 }, (_, i) => mkCfg(`Active-${String(i).padStart(3, '0')}`, 40 + (i % 20)));
      const page2 = Array.from({ length: 61 }, (_, i) => mkCfg(`Active-${String(100 + i).padStart(3, '0')}`, 50 + (i % 15)));
      const seen = [];
      const fetchJSON = async u => {
        seen.push(u);
        if (u.includes('/launchers/')) return { results: [{ serial_number: 'B1067', flights: 20, launcher_config: { name: 'Falcon 9' } }] };
        if (u.includes('offset=100')) return { count: 161, next: null, results: page2 };
        return { count: 161, next: 'https://ll.thespacedevs.com/2.3.0/launcher_configurations/?active=true&limit=100&offset=100', results: page1 };
      };
      const out = await fetchFleet({ outDir: url, fetchJSON });
      expect(seen).toHaveLength(3);
      expect(out.configs).toHaveLength(161);
      const disk = JSON.parse(readFileSync(join(p, 'fleet.json'), 'utf8'));
      expect(disk.configs).toHaveLength(161);
      expect(disk.configs[160].name).toBe('Active-160');
      expect(warn).not.toHaveBeenCalled();

      // Count > 200: warns and still only makes 3 calls (never loops)
      const seen2 = [];
      const fetchOver = async u => {
        seen2.push(u);
        if (u.includes('/launchers/')) return { results: [{ serial_number: 'B1' }] };
        if (u.includes('offset=100')) return { count: 215, next: 'page3', results: page2 };
        return { count: 215, next: 'page2', results: page1 };
      };
      await fetchFleet({ outDir: url, fetchJSON: fetchOver });
      expect(seen2).toHaveLength(3);
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/215.*200/));
    } finally {
      warn.mockRestore();
      rmSync(p, { recursive: true, force: true });
    }
  });

  it('keeps the previous fleet.json when the second page fails (never writes half a list)', async () => {
    const { p, url } = tmpDir();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const prev = JSON.stringify({ v: 1, at: '2026-01-01T00:00:00Z', boosters: [], configs: [{ name: 'Old Rocket', height: 55 }] });
      writeFileSync(join(p, 'fleet.json'), prev);
      const fetchJSON = async u => {
        if (u.includes('/launchers/')) return { results: [{ serial_number: 'B1' }] };
        if (u.includes('offset=100')) throw new Error('503 Service Unavailable');
        return { count: 161, results: [mkCfg('Half List Rocket', 60)] };
      };
      const out = await fetchFleet({ outDir: url, fetchJSON });
      expect(out).toBeNull();
      expect(readFileSync(join(p, 'fleet.json'), 'utf8')).toBe(prev);
      expect(warn).toHaveBeenCalled();
    } finally {
      warn.mockRestore();
      rmSync(p, { recursive: true, force: true });
    }
  });

  it('grows rocket-sizes.json by one page an hour, omits rockets without length, preserves pages on failure, stops when complete, and skips when fleet or stations ran', async () => {
    const { p, url } = tmpDir();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const T0 = Date.parse('2026-05-01T00:00:00Z');
      const pages = {
        0: Array.from({ length: 100 }, (_, i) => mkCfg(`RetA-${i}`, i === 0 ? null : 30 + (i % 10), 3.0, false)),
        100: Array.from({ length: 100 }, (_, i) => mkCfg(`RetB-${i}`, 40 + (i % 10), i === 0 ? null : 4.2, false)),
        200: Array.from({ length: 100 }, (_, i) => mkCfg(`RetC-${i}`, 50 + (i % 10), 5.0, false)),
        300: Array.from({ length: 71 }, (_, i) => mkCfg(`RetD-${i}`, 60 + (i % 10), 6.0, false)),
      };
      const calls = [];
      let failOffset200 = true;
      const fetchJSON = async u => {
        calls.push(u);
        const m = u.match(/offset=(\d+)/);
        const off = m ? Number(m[1]) : 0;
        if (off === 200 && failOffset200) throw new Error('503 upstream');
        return { count: 371, next: off + pages[off].length < 371 ? 'more' : null, results: pages[off] };
      };

      // Runs that fetch stations.json or fleet.json must fetch no sizes
      expect(await fetchRocketSizes({ outDir: url, fetchJSON, now: T0, fetchedStations: true })).toBeNull();
      expect(await fetchRocketSizes({ outDir: url, fetchJSON, now: T0, fetchedFleet: true })).toBeNull();
      expect(calls).toHaveLength(0);

      // Hour 0: page 1 (offset 0 -> next 100); RetA-0 has null length and is omitted
      const r1 = await fetchRocketSizes({ outDir: url, fetchJSON, now: T0 });
      expect(calls).toHaveLength(1);
      expect(r1.v).toBe(1);
      expect(r1.next).toBe(100);
      expect(Object.keys(r1.sizes)).toHaveLength(99);
      expect(r1.sizes['RetA-0']).toBeUndefined();
      expect(r1.sizes['RetA-1']).toEqual({ h: 31, d: 3 });

      // 30 minutes later: within 1 hour, must not fetch
      await fetchRocketSizes({ outDir: url, fetchJSON, now: T0 + 30 * 60e3 });
      expect(calls).toHaveLength(1);

      // Hour 1: page 2 (offset 100 -> next 200)
      const r2 = await fetchRocketSizes({ outDir: url, fetchJSON, now: T0 + 60 * 60e3 });
      expect(calls).toHaveLength(2);
      expect(r2.next).toBe(200);
      expect(Object.keys(r2.sizes)).toHaveLength(199);
      expect(r2.sizes['RetB-0']).toEqual({ h: 40 }); // diameter omitted when null

      // Hour 2: page 3 fails -> keeps pages 1 & 2 intact, next stays 200
      const rFail = await fetchRocketSizes({ outDir: url, fetchJSON, now: T0 + 120 * 60e3 });
      expect(calls).toHaveLength(3);
      expect(rFail.next).toBe(200);
      expect(Object.keys(rFail.sizes)).toHaveLength(199);
      expect(warn).toHaveBeenCalled();

      // Hour 3: page 3 succeeds (offset 200 -> next 300)
      failOffset200 = false;
      const r3 = await fetchRocketSizes({ outDir: url, fetchJSON, now: T0 + 180 * 60e3 });
      expect(calls).toHaveLength(4);
      expect(r3.next).toBe(300);
      expect(Object.keys(r3.sizes)).toHaveLength(299);

      // Hour 4: page 4 (71 items -> complete, next: null)
      const r4 = await fetchRocketSizes({ outDir: url, fetchJSON, now: T0 + 240 * 60e3 });
      expect(calls).toHaveLength(5);
      expect(r4.next).toBeNull();
      expect(Object.keys(r4.sizes)).toHaveLength(370);

      // Hour 5 and day 29: complete -> no more calls
      await fetchRocketSizes({ outDir: url, fetchJSON, now: T0 + 300 * 60e3 });
      await fetchRocketSizes({ outDir: url, fetchJSON, now: T0 + 240 * 60e3 + 29 * 86400e3 });
      expect(calls).toHaveLength(5);

      // After 30 days: starts refreshing again from offset 0
      const rRefresh = await fetchRocketSizes({ outDir: url, fetchJSON, now: T0 + 240 * 60e3 + 31 * 86400e3 });
      expect(calls).toHaveLength(6);
      expect(calls[5]).toContain('offset=0');
      expect(rRefresh.next).toBe(100);
    } finally {
      warn.mockRestore();
      rmSync(p, { recursive: true, force: true });
    }
  });

  it('gives a retired rocket its height in rockets.json (fleet.json first, then rocket-sizes.json), omits unknown heights, and never puts retired rockets into fleet.json', () => {
    const { p, url } = tmpDir();
    try {
      mkdirSync(join(p, 'archive'), { recursive: true });
      writeFileSync(join(p, 'archive', 'index.json'), JSON.stringify({
        v: 1, at: '2026-05-01T00:00:00Z', cos: { spacex: { n: 1 }, usa: { n: 1 }, other: { n: 1 } },
      }));
      writeFileSync(join(p, 'archive', 'spacex.json'), JSON.stringify({ v: 1, co: 'spacex', tl: [], L: [row('1', '2026-01-01T00:00:00Z', 'Falcon 9')] }));
      writeFileSync(join(p, 'archive', 'usa.json'), JSON.stringify({ v: 1, co: 'usa', tl: [], L: [row('2', '2011-07-08T15:29:00Z', 'Space Shuttle')] }));
      writeFileSync(join(p, 'archive', 'other.json'), JSON.stringify({ v: 1, co: 'other', tl: [], L: [row('3', '2024-01-01T00:00:00Z', 'Mystery Booster')] }));

      const fleetObj = { v: 1, at: '2026-05-01T00:00:00Z', boosters: [], configs: [{ name: 'Falcon 9', height: 70, launches: 400 }] };
      writeFileSync(join(p, 'fleet.json'), JSON.stringify(fleetObj));
      writeFileSync(join(p, 'rocket-sizes.json'), JSON.stringify({
        v: 1, at: '2026-05-01T00:00:00Z', next: null,
        sizes: {
          'Falcon 9 v1.0': { h: 47.8, d: 3.66 },   // must lose to fleet.json's 70 m
          'Space Shuttle': { h: 56.1, d: 8.7 },    // retired: fills rockets.json only
        },
      }));

      const out = writeRockets({ outDir: url });
      const f9 = out.families.find(f => f.id === 'falcon').members[0];
      const shuttle = out.families.find(f => f.id === 'space-shuttle').members[0];
      const mystery = out.families.find(f => f.id === 'mystery-booster').members[0];
      expect(f9.h).toBe(70);
      expect('d' in f9).toBe(false);
      expect(shuttle.h).toBe(56.1);
      expect(shuttle.d).toBe(8.7);
      expect('h' in mystery).toBe(false);
      expect('d' in mystery).toBe(false);

      // Retired rocket is not in fleet.json
      const fleetAfter = JSON.parse(readFileSync(join(p, 'fleet.json'), 'utf8'));
      expect(fleetAfter.configs.some(c => /Space Shuttle/i.test(c.name))).toBe(false);
    } finally {
      rmSync(p, { recursive: true, force: true });
    }
  });

  it('adds diameter d to rockets.json from fleet.json first, else rocket-sizes.json, omitting non-positive/missing d while keeping h and v=1 unchanged', () => {
    const { p, url } = tmpDir();
    try {
      mkdirSync(join(p, 'archive'), { recursive: true });
      writeFileSync(join(p, 'archive', 'index.json'), JSON.stringify({
        v: 1, at: '2026-05-01T00:00:00Z', cos: { spacex: { n: 2 }, usa: { n: 1 }, other: { n: 2 } },
      }));
      writeFileSync(join(p, 'archive', 'spacex.json'), JSON.stringify({
        v: 1, co: 'spacex', tl: [],
        L: [
          row('1', '2026-01-01T00:00:00Z', 'Falcon 9 Block 5'),
          row('2', '2026-02-01T00:00:00Z', 'Starship'),
        ],
      }));
      writeFileSync(join(p, 'archive', 'usa.json'), JSON.stringify({
        v: 1, co: 'usa', tl: [],
        L: [row('3', '2011-07-08T15:29:00Z', 'Space Shuttle')],
      }));
      writeFileSync(join(p, 'archive', 'other.json'), JSON.stringify({
        v: 1, co: 'other', tl: [],
        L: [
          row('4', '2024-01-01T00:00:00Z', 'No Width Active'),
          row('5', '2020-01-01T00:00:00Z', 'No Width Retired'),
        ],
      }));

      writeFileSync(join(p, 'fleet.json'), JSON.stringify({
        v: 1, at: '2026-05-01T00:00:00Z', boosters: [],
        configs: [
          { name: 'Falcon 9', height: 70, diameter: 3.65, launches: 500 },
          { name: 'Starship', height: 124.4, diameter: 9, launches: 5 },
          { name: 'No Width Active', height: 42, diameter: 0, launches: 2 },
        ],
      }));
      writeFileSync(join(p, 'rocket-sizes.json'), JSON.stringify({
        v: 1, at: '2026-05-01T00:00:00Z', next: null,
        sizes: {
          'Falcon 9 v1.0': { h: 47.8, d: 3.66 },
          'Space Shuttle': { h: 56.1, d: 8.7 },
          'No Width Retired': { h: 31 },
        },
      }));

      const out = writeRockets({ outDir: url });
      expect(out.v).toBe(1);
      expect(out.at).toBe('2026-05-01T00:00:00Z');

      // Both h and d from fleet.json
      const f9 = out.families.find(f => f.id === 'falcon').members[0];
      expect(f9).toEqual({
        id: 'falcon-9', name: 'Falcon 9', first: 2026, last: '2026-01-01T00:00:00Z',
        n: 1, names: ['Falcon 9 Block 5'], h: 70, d: 3.65,
      });
      const ss = out.families.find(f => f.id === 'starship').members[0];
      expect(ss.h).toBe(124.4);
      expect(ss.d).toBe(9);

      // Only in rocket-sizes.json -> gets both h and d
      const shuttle = out.families.find(f => f.id === 'space-shuttle').members[0];
      expect(shuttle).toEqual({
        id: 'space-shuttle', name: 'Space Shuttle', first: 2011, last: '2011-07-08T15:29:00Z',
        n: 1, names: ['Space Shuttle'], h: 56.1, d: 8.7,
      });

      // Without a positive diameter (0 in fleet.json or omitted in rocket-sizes.json) -> no "d", keeps "h"
      const nwa = out.families.find(f => f.id === 'no-width-active').members[0];
      expect(nwa.h).toBe(42);
      expect('d' in nwa).toBe(false);
      const nwr = out.families.find(f => f.id === 'no-width-retired').members[0];
      expect(nwr.h).toBe(31);
      expect('d' in nwr).toBe(false);
    } finally {
      rmSync(p, { recursive: true, force: true });
    }
  });
});

describe('tried.json cooldowns and 48-hour Launch Library rate budget', () => {
  it('writes tried.json before requests go out and treats missing or broken tried.json as never tried', async () => {
    const { p, url } = tmpDir();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const T0 = Date.parse('2026-06-01T00:00:00Z');
      // Missing tried.json
      expect(readTried(url)).toEqual({});
      // Broken tried.json and broken calls list count as empty
      writeFileSync(join(p, 'tried.json'), '{not valid json');
      expect(readTried(url)).toEqual({});
      expect(recentCalls(url, T0)).toEqual([]);
      writeFileSync(join(p, 'tried.json'), JSON.stringify({ stations: 'nope', fleet: null, calls: 'broken' }));
      expect(readTried(url)).toEqual({});
      expect(recentCalls(url, T0)).toEqual([]);
      writeFileSync(join(p, 'tried.json'), JSON.stringify({ calls: [null, 'bad', new Date(T0 - 61 * 60e3).toISOString(), new Date(T0 - 10 * 60e3).toISOString()] }));
      expect(recentCalls(url, T0)).toEqual([new Date(T0 - 10 * 60e3).toISOString()]);

      // Verify tried.json (including calls) is written BEFORE fetchJSON is invoked (even when the request fails)
      writeFileSync(join(p, 'tried.json'), JSON.stringify({}));
      let triedDuringStations = null;
      await fetchStations({
        outDir: url, now: T0,
        fetchJSON: async () => {
          triedDuringStations = JSON.parse(readFileSync(join(p, 'tried.json'), 'utf8'));
          throw new Error('503 refused');
        },
      });
      expect(triedDuringStations?.stations).toBe(new Date(T0).toISOString());
      expect(triedDuringStations?.calls?.length).toBeGreaterThanOrEqual(1);
      expect(recentCalls(url, T0)).toHaveLength(2);

      let triedDuringFleet = null;
      await fetchFleet({
        outDir: url, now: T0 + 1000,
        fetchJSON: async () => {
          triedDuringFleet = JSON.parse(readFileSync(join(p, 'tried.json'), 'utf8'));
          throw new Error('503 refused');
        },
      });
      expect(triedDuringFleet?.stations).toBe(new Date(T0).toISOString());
      expect(triedDuringFleet?.fleet).toBe(new Date(T0 + 1000).toISOString());
      expect(recentCalls(url, T0 + 1000)).toHaveLength(5);

      // Calls older than 60 minutes are dropped when a new call is recorded
      recordCall(T0 + 61 * 60e3, url);
      expect(recentCalls(url, T0 + 61 * 60e3)).toHaveLength(1);
    } finally {
      warn.mockRestore();
      rmSync(p, { recursive: true, force: true });
    }
  });

  it('does not count CelesTrak or site-restore calls, enforces priority order, skips without marking tried, and preserves later/recent launches on 1-call fallback', async () => {
    const { p, url } = tmpDir();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const T0 = Date.parse('2026-06-01T12:00:00Z');
      const mkLL = (id, name, net, status = 'Go') => ({
        id, name, net, net_precision: { abbrev: 'MIN', name: 'Minute' }, status: { abbrev: status, name: status },
        launch_service_provider: { name: 'SpaceX', abbrev: 'SpX' },
        rocket: { configuration: { name: 'Falcon 9', full_name: 'Falcon 9 Block 5' } },
        mission: { name: id, orbit: { abbrev: 'LEO' } },
        pad: { name: 'SLC-40', latitude: 28.56, longitude: -80.58, location: { name: 'Cape Canaveral', timezone_name: 'America/New_York' } },
      });

      mkdirSync(join(p, 'archive'), { recursive: true });
      writeFileSync(join(p, 'archive', 'index.json'), JSON.stringify({ v: 1, at: new Date(T0).toISOString(), cursor: null, done: true, pageAt: null, cos: {} }));
      writeFileSync(join(p, 'launch-history.json'), JSON.stringify({ v: 1, updated: new Date(T0).toISOString() }));

      let upStatus = 'Go';
      const fetchedUrls = [];
      const fetchJSON = async u => {
        fetchedUrls.push(u);
        if (u.includes('celestrak.org')) {
          return [{ OBJECT_NAME: 'ISS (ZARYA)', OBJECT_ID: '1998-067A', NORAD_CAT_ID: 25544, EPOCH: '2026-06-01T11:00:00', MEAN_MOTION: 15.5, ECCENTRICITY: 0.0001, INCLINATION: 51.64, RA_OF_ASC_NODE: 100, ARG_OF_PERICENTER: 0, MEAN_ANOMALY: 0 }];
        }
        if (u.includes('ixora-studios.github.io')) {
          const err = new Error('404 Not Found');
          err.status = 404;
          throw err;
        }
        if (u.includes('offset=40')) return { results: [mkLL('later-1', 'Falcon 9 | Later 1', '2026-06-05T12:00:00Z'), mkLL('later-2', 'Falcon 9 | Later 2', '2026-06-06T12:00:00Z')] };
        if (u.includes('/launches/upcoming/')) return { results: [mkLL('up-1', 'Falcon 9 | Up 1', '2026-06-01T15:00:00Z', upStatus)] };
        if (u.includes('/launches/previous/')) return { results: [mkLL('rec-1', 'Falcon 9 | Recent 1', '2026-05-30T12:00:00Z', 'Success')] };
        if (u.includes('/space_stations/') || u.includes('/expeditions/')) return { results: [] };
        if (u.includes('/launchers/') || u.includes('/launcher_configurations/')) return { count: 1, next: null, results: [] };
        throw new Error('unexpected url: ' + u);
      };

      // Full run with CelesTrak + launches(3) + stations(2) + fleet(3) = 8 LL calls (CelesTrak does not count)
      await runScheduled({ outDir: url, fetchJSON, now: T0, retryDelayMs: 0, includeSats: true });
      expect(fetchedUrls.some(u => u.includes('celestrak.org'))).toBe(true);
      expect(recentCalls(url, T0)).toHaveLength(8);

      let doc = JSON.parse(readFileSync(join(p, 'launches.json'), 'utf8'));
      expect(doc.launches.map(l => l.id)).toEqual(['up-1', 'later-1', 'later-2']);
      expect(doc.recent.map(l => l.id)).toEqual(['rec-1']);

      // Priority order with 4 calls of room (10 used): launches(1, the rest is fresh) + stations(2) run; fleet(3), archive(1), sizes(1) are left out
      const Tprio = T0 + 10 * 60e3;
      writeFileSync(join(p, 'tried.json'), JSON.stringify({
        calls: Array.from({ length: 10 }, (_, i) => new Date(Tprio - (i + 1) * 60e3).toISOString()),
      }));
      writeFileSync(join(p, 'stations.json'), JSON.stringify({ v: 1, at: new Date(T0 - 120 * 60e3).toISOString(), stations: [{ id: 4, name: 'ISS' }] }));
      writeFileSync(join(p, 'fleet.json'), JSON.stringify({ v: 1, at: new Date(T0 - 800 * 60e3).toISOString(), boosters: [], configs: [{ name: 'Old', height: 50 }] }));
      writeFileSync(join(p, 'archive', 'index.json'), JSON.stringify({ v: 1, at: new Date(T0).toISOString(), cursor: '2025-01-01T00:00:00Z', done: false, pageAt: null, cos: {} }));
      fetchedUrls.length = 0;
      await runScheduled({ outDir: url, fetchJSON, now: Tprio, retryDelayMs: 0, includeSats: false });
      expect(fetchedUrls.some(u => u.includes('/launches/upcoming/'))).toBe(true);
      expect(fetchedUrls.some(u => u.includes('/space_stations/'))).toBe(true);
      expect(fetchedUrls.some(u => u.includes('/launchers/'))).toBe(false);
      expect(fetchedUrls.some(u => u.includes('net__lt='))).toBe(false);
      expect(fetchedUrls.some(u => u.includes('active=false'))).toBe(false);
      expect(readTried(url).stations).toBe(new Date(Tprio).toISOString());
      expect(readTried(url).fleet).toBeUndefined();
      expect(JSON.parse(readFileSync(join(p, 'fleet.json'), 'utf8')).configs[0].name).toBe('Old');

      // Seed 13 calls in the last 60 minutes (only 1 call of room left) and expire stations/fleet
      const T1 = T0 + 20 * 60e3;
      writeFileSync(join(p, 'tried.json'), JSON.stringify({
        calls: Array.from({ length: 13 }, (_, i) => new Date(T1 - (i + 1) * 60e3).toISOString()),
      }));
      writeFileSync(join(p, 'stations.json'), JSON.stringify({ v: 1, at: new Date(T0 - 120 * 60e3).toISOString(), stations: [{ id: 4, name: 'ISS' }] }));
      writeFileSync(join(p, 'fleet.json'), JSON.stringify({ v: 1, at: new Date(T0 - 800 * 60e3).toISOString(), boosters: [], configs: [{ name: 'Old', height: 50 }] }));

      upStatus = 'Hold';
      fetchedUrls.length = 0;
      await runScheduled({ outDir: url, fetchJSON, now: T1, retryDelayMs: 0, includeSats: false });

      // Only the first launch call went out; stations and fleet were skipped and NOT marked tried
      expect(fetchedUrls.filter(u => u.includes('thespacedevs.com'))).toHaveLength(1);
      expect(fetchedUrls.some(u => u.includes('limit=40&mode=detailed'))).toBe(true);
      expect(readTried(url).stations).toBeUndefined();
      expect(readTried(url).fleet).toBeUndefined();
      expect(JSON.parse(readFileSync(join(p, 'stations.json'), 'utf8')).stations).toHaveLength(1);
      expect(JSON.parse(readFileSync(join(p, 'fleet.json'), 'utf8')).configs[0].name).toBe('Old');

      // Soonest launch updated, and NO launch lost from later or recent
      doc = JSON.parse(readFileSync(join(p, 'launches.json'), 'utf8'));
      expect(doc.at).toBe(new Date(T1).toISOString());
      expect(doc.launches.map(l => l.id)).toEqual(['up-1', 'later-1', 'later-2']);
      expect(doc.launches.find(l => l.id === 'up-1').status).toBe('Hold');
      expect(doc.recent.map(l => l.id)).toEqual(['rec-1']);

      // Now 14 calls are used (0 room left): launches.json stays untouched and run finishes normally
      const T2 = T1 + 5 * 60e3;
      const beforeT2 = readFileSync(join(p, 'launches.json'), 'utf8');
      fetchedUrls.length = 0;
      await runScheduled({ outDir: url, fetchJSON, now: T2, retryDelayMs: 0, includeSats: false });
      expect(fetchedUrls.filter(u => u.includes('thespacedevs.com'))).toHaveLength(0);
      expect(readFileSync(join(p, 'launches.json'), 'utf8')).toBe(beforeT2);
    } finally {
      warn.mockRestore();
      log.mockRestore();
      rmSync(p, { recursive: true, force: true });
    }
  });

  async function simulate48Hours({ failFleetPage2 = false, failStations = false, runTimes = null } = {}) {
    const { p, url } = tmpDir();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const T0 = Date.parse('2026-06-01T00:07:00Z');
      // Seed completed archive and history (as in production cache)
      mkdirSync(join(p, 'archive'), { recursive: true });
      writeFileSync(join(p, 'archive', 'index.json'), JSON.stringify({ v: 1, at: new Date(T0).toISOString(), cursor: null, done: true, pageAt: null, cos: {} }));
      writeFileSync(join(p, 'launch-history.json'), JSON.stringify({ v: 1, updated: new Date(T0).toISOString() }));

      const mkCfg = (name, length) => ({ name, full_name: name, length, diameter: 3.7, active: true, total_launch_count: 5 });
      const mkLL = (id, name, net, status = 'Go') => ({
        id, name, net, net_precision: { abbrev: 'MIN', name: 'Minute' }, status: { abbrev: status, name: status },
        launch_service_provider: { name: 'SpaceX', abbrev: 'SpX' },
        rocket: { configuration: { name: 'Falcon 9', full_name: 'Falcon 9 Block 5' } },
        mission: { name: id, orbit: { abbrev: 'LEO' } },
        pad: { name: 'SLC-40', latitude: 28.56, longitude: -80.58, location: { name: 'Cape Canaveral', timezone_name: 'America/New_York' } },
      });
      const retiredPages = {
        0: Array.from({ length: 100 }, (_, i) => ({ name: `Ret0-${i}`, length: 40, diameter: 3 })),
        100: Array.from({ length: 100 }, (_, i) => ({ name: `Ret1-${i}`, length: 45, diameter: 3 })),
        200: Array.from({ length: 100 }, (_, i) => ({ name: `Ret2-${i}`, length: 50, diameter: 3 })),
        300: Array.from({ length: 71 }, (_, i) => ({ name: `Ret3-${i}`, length: 55, diameter: 3 })),
      };

      const llCalls = [];
      let curNow = T0;
      const fetchJSON = async u => {
        if (u.includes('thespacedevs.com')) {
          llCalls.push({ t: curNow, url: u });
          if (u.includes('/space_stations/') || u.includes('/expeditions/')) {
            if (failStations) throw new Error('429 Too Many Requests');
            return { results: [] };
          }
          if (u.includes('/launchers/')) return { results: [{ serial_number: 'B1' }] };
          if (u.includes('/launcher_configurations/') && u.includes('active=true')) {
            if (u.includes('offset=100')) {
              if (failFleetPage2) throw new Error('503 Service Unavailable');
              return { count: 161, next: null, results: [mkCfg('Vulcan', 61.6)] };
            }
            return { count: 161, next: 'page2', results: [mkCfg('Falcon 9', 70)] };
          }
          if (u.includes('/launcher_configurations/') && u.includes('active=false')) {
            const m = u.match(/offset=(\d+)/);
            const off = m ? Number(m[1]) : 0;
            const res = retiredPages[off] || [];
            return { count: 371, next: off + res.length < 371 ? 'more' : null, results: res };
          }
          if (u.includes('offset=40')) {
            return { results: [mkLL('later-1', 'Falcon 9 | Later 1', '2026-06-10T12:00:00Z'), mkLL('later-2', 'Falcon 9 | Later 2', '2026-06-12T12:00:00Z')] };
          }
          if (u.includes('/launches/upcoming/')) {
            return { results: [mkLL('up-1', 'Falcon 9 | Up 1', '2026-06-04T12:00:00Z')] };
          }
          if (u.includes('/launches/previous/')) {
            return { results: [mkLL('rec-1', 'Falcon 9 | Recent 1', '2026-05-30T12:00:00Z', 'Success')] };
          }
        }
        const err = new Error('404 Not Found');
        err.status = 404;
        throw err;
      };

      const times = runTimes || Array.from({ length: 48 * 3 }, (_, i) => T0 + i * 20 * 60e3);
      let maxLaunchAgeMs = 0;
      let lostLaterOrRecent = false;
      let singleCallLaunchRuns = 0;

      for (const t of times) {
        curNow = t;
        const callsBefore = llCalls.length;
        await runScheduled({ outDir: url, fetchJSON, now: curNow, retryDelayMs: 0, includeSats: false });
        const runLaunchCalls = llCalls.slice(callsBefore).filter(c => c.url.includes('/launches/')).length;
        if (runLaunchCalls === 1) singleCallLaunchRuns++;
        const doc = JSON.parse(readFileSync(join(p, 'launches.json'), 'utf8'));
        const ageMs = curNow - Date.parse(doc.at);
        if (ageMs > maxLaunchAgeMs) maxLaunchAgeMs = ageMs;
        const ids = new Set(doc.launches.map(l => l.id));
        const rids = new Set(doc.recent.map(l => l.id));
        if (!ids.has('later-1') || !ids.has('later-2') || !rids.has('rec-1')) lostLaterOrRecent = true;
      }

      // Count Launch Library calls in every sliding 60-minute window [t, t + 60 min)
      let maxIn60Min = 0;
      for (let i = 0; i < llCalls.length; i++) {
        const start = llCalls[i].t;
        let count = 0;
        for (let j = i; j < llCalls.length && llCalls[j].t < start + 60 * 60e3; j++) count++;
        if (count > maxIn60Min) maxIn60Min = count;
      }

      // Check that no rocket-sizes call happened during or within 55 min after any fleet attempt
      const fleetTimes = [...new Set(llCalls.filter(c => c.url.includes('/launchers/')).map(c => c.t))];
      const sizeTimes = llCalls.filter(c => c.url.includes('active=false')).map(c => c.t);
      const sizesTooCloseToFleet = sizeTimes.filter(st => fleetTimes.some(ft => st >= ft && st - ft < 55 * 60e3));

      const stationsTimes = [...new Set(llCalls.filter(c => c.url.includes('/space_stations/')).map(c => c.t))];
      const sizesDoc = existsSync(join(p, 'rocket-sizes.json')) ? JSON.parse(readFileSync(join(p, 'rocket-sizes.json'), 'utf8')) : null;
      return { maxIn60Min, maxLaunchAgeMs, lostLaterOrRecent, singleCallLaunchRuns, fleetTimes, stationsTimes, sizeTimes, sizesTooCloseToFleet, sizesDoc };
    } finally {
      warn.mockRestore();
      log.mockRestore();
      rmSync(p, { recursive: true, force: true });
    }
  }

  it('never exceeds 14 Launch Library calls in any sliding 60 minutes across 48 hours in all 4 scenarios', async () => {
    // 1. Everything works: fleet every 12 h (4 runs), stations every 1 h (48 runs), sizes completes all 4 pages
    const ok = await simulate48Hours();
    expect(ok.maxIn60Min).toBeLessThanOrEqual(14);
    expect(ok.maxLaunchAgeMs).toBeLessThanOrEqual(60 * 60e3);
    expect(ok.lostLaterOrRecent).toBe(false);
    expect(ok.fleetTimes).toHaveLength(4);
    expect(ok.stationsTimes).toHaveLength(48);
    expect(ok.sizeTimes).toHaveLength(4);
    expect(ok.sizesTooCloseToFleet).toEqual([]);
    expect(ok.sizesDoc?.next).toBeNull();

    // 2. Second fleet page always fails: fleet retries every 3 h (16 runs, 175 min cooldown), sizes stays clear of fleet and completes
    const badFleet = await simulate48Hours({ failFleetPage2: true });
    expect(badFleet.maxIn60Min).toBeLessThanOrEqual(14);
    expect(badFleet.maxLaunchAgeMs).toBeLessThanOrEqual(60 * 60e3);
    expect(badFleet.lostLaterOrRecent).toBe(false);
    expect(badFleet.fleetTimes).toHaveLength(16);
    expect(badFleet.stationsTimes).toHaveLength(48);
    expect(badFleet.sizeTimes).toHaveLength(4);
    expect(badFleet.sizesTooCloseToFleet).toEqual([]);
    expect(badFleet.sizesDoc?.next).toBeNull();

    // 3. Stations always fail: stations retries every 1 h (48 runs, 55 min cooldown)
    const badStations = await simulate48Hours({ failStations: true });
    expect(badStations.maxIn60Min).toBeLessThanOrEqual(14);
    expect(badStations.maxLaunchAgeMs).toBeLessThanOrEqual(60 * 60e3);
    expect(badStations.lostLaterOrRecent).toBe(false);
    expect(badStations.stationsTimes).toHaveLength(48);
    expect(badStations.fleetTimes).toHaveLength(4);
    expect(badStations.sizeTimes).toHaveLength(4);
    expect(badStations.sizesTooCloseToFleet).toEqual([]);

    // 4. Both fail: stations every 1 h, fleet every 3 h, sizes still clear of fleet, never over 14/h
    const badBoth = await simulate48Hours({ failFleetPage2: true, failStations: true });
    expect(badBoth.maxIn60Min).toBeLessThanOrEqual(14);
    expect(badBoth.maxLaunchAgeMs).toBeLessThanOrEqual(60 * 60e3);
    expect(badBoth.lostLaterOrRecent).toBe(false);
    expect(badBoth.stationsTimes).toHaveLength(48);
    expect(badBoth.fleetTimes).toHaveLength(16);
    expect(badBoth.sizeTimes).toHaveLength(4);
    expect(badBoth.sizesTooCloseToFleet).toEqual([]);
    expect(badBoth.sizesDoc?.next).toBeNull();
  }, 20000);

  it('stays at or below 14 calls/h across 48 hours of jittered 14-26 min runs plus 3 extra runs in one hour, with launches.json never older than 60 min and no lost launches', async () => {
    const T0 = Date.parse('2026-06-01T00:07:00Z');
    // Deterministic gaps spanning 14 to 26 minutes over 48 hours
    const gaps = [14, 26, 15, 25, 16, 24, 18, 22, 14, 15, 26, 25, 17, 23, 19, 21, 14, 16, 15, 26, 24, 20];
    const runTimes = [T0];
    let cur = T0;
    let idx = 0;
    while (cur < T0 + 48 * 3600e3) {
      cur += gaps[idx++ % gaps.length] * 60e3;
      if (cur <= T0 + 48 * 3600e3) runTimes.push(cur);
    }
    // Add three extra runs within one hour (e.g. merges to main during hour 6)
    const burstBase = T0 + 6 * 3600e3;
    runTimes.push(burstBase + 4 * 60e3, burstBase + 19 * 60e3, burstBase + 38 * 60e3);
    runTimes.sort((a, b) => a - b);

    for (const opts of [
      {},
      { failFleetPage2: true },
      { failStations: true },
      { failFleetPage2: true, failStations: true },
    ]) {
      const res = await simulate48Hours({ ...opts, runTimes });
      expect(res.maxIn60Min).toBeLessThanOrEqual(14);
      expect(res.maxLaunchAgeMs).toBeLessThanOrEqual(60 * 60e3);
      expect(res.lostLaterOrRecent).toBe(false);
      expect(res.singleCallLaunchRuns).toBeGreaterThan(0);
    }
  }, 20000);

  it('stays within 14 calls/h with a run every 10 minutes plus GitHub\'s own runs and merges, and the soonest launches are never older than 10 minutes', async () => {
    const T0 = Date.parse('2026-06-01T00:03:00Z'), jitter = [0, 1, 0, 2, 1, 0, 3, 0, 1, 2];
    const runTimes = Array.from({ length: 48 * 6 }, (_, i) => T0 + (i * 10 + jitter[i % jitter.length]) * 60e3);
    for (let h = 5; h < 48; h += 6) runTimes.push(T0 + (h * 60 + 17) * 60e3);                       // GitHub's schedule, hours apart
    runTimes.push(...[4, 9, 14, 19, 26, 33].map(m => T0 + (20 * 60 + m) * 60e3 + 30e3));             // six merges in half an hour
    runTimes.sort((a, b) => a - b);
    for (const opts of [{}, { failFleetPage2: true }, { failStations: true }, { failFleetPage2: true, failStations: true }]) {
      const res = await simulate48Hours({ ...opts, runTimes });
      expect(res.maxIn60Min).toBeLessThanOrEqual(14);
      expect(res.maxLaunchAgeMs).toBeLessThanOrEqual(10 * 60e3);
      expect(res.lostLaterOrRecent).toBe(false);
      expect(res.fleetTimes.length).toBeGreaterThanOrEqual(4);
      expect(res.stationsTimes.length).toBeGreaterThanOrEqual(40);
    }
  }, 30000);
});

describe('launches between two full fetches', () => {
  const T0 = Date.parse('2026-06-01T12:00:00Z'), min = m => T0 + m * 60e3, iso = m => new Date(min(m)).toISOString();
  const ll = (id, net, status = 'Go') => ({
    id, name: 'Falcon 9 | ' + id, net, net_precision: { abbrev: 'MIN' }, status: { abbrev: status, name: status },
    launch_service_provider: { name: 'SpaceX', abbrev: 'SpX' }, rocket: { configuration: { name: 'Falcon 9', full_name: 'Falcon 9 Block 5' } },
    mission: { name: id, orbit: { abbrev: 'LEO' } }, pad: { name: 'SLC-40', latitude: 28.5, longitude: -80.5, location: { name: 'Cape', timezone_name: 'America/New_York' } },
  });
  /** a world whose three lists the test changes between runs */
  function world() {
    const { p, url } = tmpDir(), w = { soon: [], later: [], prev: [], calls: [] };
    const quiet = ['warn', 'log'].map(k => vi.spyOn(console, k).mockImplementation(() => {}));
    mkdirSync(join(p, 'archive'), { recursive: true });
    writeFileSync(join(p, 'archive', 'index.json'), JSON.stringify({ v: 1, at: iso(0), cursor: null, done: true, pageAt: null, cos: {} }));
    writeFileSync(join(p, 'launch-history.json'), JSON.stringify({ v: 1, updated: iso(0) }));
    writeFileSync(join(p, 'stations.json'), JSON.stringify({ v: 1, at: iso(0), stations: [{ id: 4 }] }));
    writeFileSync(join(p, 'fleet.json'), JSON.stringify({ v: 1, at: iso(0), boosters: [], configs: [{ name: 'F', height: 50 }] }));
    writeFileSync(join(p, 'rocket-sizes.json'), JSON.stringify({ v: 1, at: iso(0), next: null, sizes: {} }));
    const fetchJSON = async u => {
      if (u.includes('/launches/')) {
        const k = u.includes('offset=40') ? 'later' : u.includes('/upcoming/') ? 'soon' : 'prev';
        w.calls.push(k); if (w[k] instanceof Error) throw w[k];
        return { results: w[k] };
      }
      throw Object.assign(new Error('404'), { status: 404 });
    };
    w.run = async m => { w.calls = []; await runScheduled({ outDir: url, fetchJSON, now: min(m), retryDelayMs: 0, includeSats: false }); return JSON.parse(readFileSync(join(p, 'launches.json'), 'utf8')); };
    w.end = () => { quiet.forEach(q => q.mockRestore()); rmSync(p, { recursive: true, force: true }); };
    return w;
  }
  const ids = l => l.map(x => x.id);

  it('asks for the soonest every run and for the other two lists once an hour; a file only minutes old is left alone', async () => {
    const w = world();
    try {
      w.soon = [ll('a', iso(600))]; w.later = [ll('z', iso(9000))]; w.prev = [ll('r', iso(-900), 'Success')];
      await w.run(0); expect(w.calls).toEqual(['soon', 'later', 'prev']);
      await w.run(4); expect(w.calls).toEqual([]);
      for (const m of [10, 20, 30, 40, 50]) { const d = await w.run(m); expect(w.calls).toEqual(['soon']); expect(d.at).toBe(iso(m)); expect(ids(d.launches)).toEqual(['a', 'z']); }
      await w.run(60); expect(w.calls).toEqual(['soon', 'later', 'prev']);
    } finally { w.end(); }
  });

  it('a launch that slips past the soonest 40 or is taken off does not stay at its old time', async () => {
    const w = world();
    try {
      w.soon = [ll('a', iso(600)), ll('gone', iso(700)), ll('b', iso(800))]; w.later = [ll('z', iso(9000))];
      await w.run(0);
      w.soon = [ll('a', iso(600)), ll('b', iso(800))];
      expect(ids((await w.run(10)).launches)).toEqual(['a', 'b', 'z']);
    } finally { w.end(); }
  });

  it('a launch that has just gone up is kept until its result is in, looked for every 15 minutes, and stands in one list only', async () => {
    const w = world();
    try {
      w.soon = [ll('up', iso(5)), ll('a', iso(600))]; w.prev = [ll('r', iso(-900), 'Success')];
      await w.run(0);
      w.soon = [ll('a', iso(600))];                                  // off the upcoming list, not in the results yet
      let d = await w.run(10); expect(w.calls).toEqual(['soon']); expect(ids(d.launches)).toContain('up');
      d = await w.run(20); expect(w.calls).toEqual(['soon', 'prev']); expect(ids(d.launches)).toContain('up');
      w.soon = [ll('up', iso(5), 'Success'), ll('a', iso(600))]; w.prev = [ll('up', iso(5), 'Success'), ll('r', iso(-900), 'Success')];
      d = await w.run(40);
      expect(ids(d.recent)).toEqual(['up', 'r']); expect(ids(d.launches)).toEqual(['a']);
      await w.run(50); expect(w.calls).toEqual(['soon']);            // the result is in: back to once an hour
    } finally { w.end(); }
  });

  it('a list that could not be fetched keeps its last good copy and is asked for again with the next run', async () => {
    const w = world();
    try {
      w.soon = [ll('a', iso(600))]; w.later = [ll('z', iso(9000))]; w.prev = [ll('r', iso(-900), 'Success')];
      await w.run(0);
      w.later = new Error('503'); w.prev = new Error('503');
      const d = await w.run(60); expect(ids(d.launches)).toEqual(['a', 'z']); expect(ids(d.recent)).toEqual(['r']);
      w.later = [ll('y', iso(9100))]; w.prev = [ll('r', iso(-900), 'Success')];
      expect(ids((await w.run(70)).launches)).toEqual(['a', 'y']);
    } finally { w.end(); }
  });
});
