// Search matching, shared by global search and the Launches filter.
import { describe, it, expect } from 'vitest';
import { within, fuzzyHas, wordHits, norm } from '../src/search/fuzzy.js';

describe('within (edit distance with a ceiling)', () => {
  it('counts edits', () => { expect(within('falcn', 'falcon', 2)).toBe(1); expect(within('hubbel', 'hubble', 2)).toBe(1); });
  it('counts a swap of neighbours as one', () => expect(within('stralink', 'starlink', 2)).toBe(1));
  it('stops past the ceiling', () => expect(within('abcdef', 'uvwxyz', 1)).toBe(2));
});

describe('fuzzyHas', () => {
  const f9 = 'Starlink Group 15-21 Falcon 9 SpaceX SLC-40 Cape Canaveral';
  it('matches word starts', () => expect(fuzzyHas(f9, 'fal 9')).toBe(true));
  it('forgives a slip in a longer word ("falcn 9")', () => expect(fuzzyHas(f9, 'falcn 9')).toBe(true));
  it('forgives two in a long one ("starlnik")', () => expect(fuzzyHas(f9, 'starlnik')).toBe(true));
  it('finds a phrase inside a name ("link")', () => expect(fuzzyHas(f9, 'link')).toBe(true));
  it('joins short names ("falcon9")', () => expect(fuzzyHas(f9, 'falcon9')).toBe(true));
  it('needs every word', () => expect(fuzzyHas(f9, 'falcon electron')).toBe(false));
  it('no typo tolerance in short words ("ula" is not "sla")', () => expect(wordHits('sla', 'ula')).toBe(false));
  it('ignores accents and case', () => { expect(norm('Māhia')).toBe('mahia'); expect(fuzzyHas('Māhia LC-1', 'MAHIA')).toBe(true); });
  it('an empty query matches everything', () => expect(fuzzyHas('anything', '  ')).toBe(true));
});
