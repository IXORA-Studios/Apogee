// @vitest-environment happy-dom
// "Over home" with nothing to show: the sky still fills the room, and it claims nothing that isn't known.
import { describe, it, expect } from 'vitest';
import * as planet from '../src/proto/planet.js';

const M = Object.values(planet).find(x => x && typeof x === 'object' && x.skySvg), me = Object.assign(Object.create(M), { livePass: null, compass: () => 'S' });
const draw = (quiet, dark = true) => me.skySvg(1, 276, 312, 0, { mini: true, dark, times: ['06:52', '06:55', '06:59'], id: 'm', quiet });

describe('the sky over home', () => {
  it('shows a pass with its place, its way and its directions', () => { const s = draw(''); expect(s).toContain('<circle cx'); expect(s).toContain('stroke-dasharray="1.5 3"'); expect(s).toMatch(/<text[^>]*>(N|E|S|W)<\/text>/); });
  it('shows only a path while no home is set: no place, no direction, no time', () => { const s = draw('ask', false); expect(s).toContain('stroke-dasharray="1.5 3"'); expect(s).not.toContain('<text'); expect(s).not.toContain('#3fe08a'); });
  it('shows the sky alone when nothing can be seen for days', () => { const s = draw('none'); expect(s).not.toContain('stroke-dasharray'); expect(s).not.toContain('<text'); expect(s).not.toContain('#3fe08a'); expect(s).toContain('<path'); });
});
