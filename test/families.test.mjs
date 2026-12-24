// Rocket families, member grouping, rockets.json generation, and Explore family ordering.
import { describe, it, expect, vi } from 'vitest';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { familyOfRocket, orderFamilies } from '../src/explore/families.mjs';
import { writeRockets } from '../scripts/fetch-data.mjs';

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
    expect(res.map(f => f.id)).toEqual(['long-march', 'terran-r', 'falcon', 'electron', 'ariane']);

    const lm = res.find(f => f.id === 'long-march');
    expect(lm.openOn).toBe('long-march-10a');
    expect(lm.members.map(m => m.id)).toEqual(['long-march-2d', 'long-march-4b', 'long-march-10a']);
    expect(lm.members[2]).toEqual({ id: 'long-march-10a', name: 'Long March 10A', first: null, last: null, n: 0, names: ['Long March 10A'] });

    const tr = res.find(f => f.id === 'terran-r');
    expect(tr.openOn).toBe('terran-r');
    expect(tr.members).toEqual([{ id: 'terran-r', name: 'Terran R', first: null, last: null, n: 0, names: ['Terran R'] }]);

    // Input was not mutated
    expect(sampleFamilies.find(f => f.id === 'long-march').members).toHaveLength(2);
  });
});
