// The ground is drawn from two grids: one round the whole planet, and a fine one laid over it under the camera. Near the ground the fine one
// covers nearly all that is in view, so the part of the coarse one that lies under it is left out instead of being painted twice.
/**
 * The runs of the coarse grid's triangles still to draw, as [first index, how many]. The grid has nx by ny cells of two triangles, row by row
 * from the north pole and from 180 degrees west. lon0..lat1: what the fine grid covers, in radians. One whole cell stays under its edge, so no
 * gap can open between the two. Across the 180th meridian nothing is left out.
 */
export function around(nx, ny, lon0, lon1, lat0, lat1) {
  const all = nx * ny * 6, x = l => (l / Math.PI + 1) / 2 * nx, y = l => (.5 - l / Math.PI) * ny, c0 = Math.ceil(x(lon0)) + 1, c1 = Math.floor(x(lon1)) - 1, r0 = Math.ceil(y(lat1)) + 1, r1 = Math.floor(y(lat0)) - 1;
  if (c1 <= c0 || r1 <= r0 || c0 < 1 || c1 > nx - 1 || r0 < 0 || r1 > ny) return [[0, all]];
  const at = (r, c) => (r * nx + c) * 6, out = [[0, at(r0, c0)]];
  for (let r = r0; r < r1; r++) { const a = at(r, c1), b = r + 1 < r1 ? at(r + 1, c0) : all; out.push([a, b - a]); }   // from the far side of the gap in one row to its near side in the next
  return out;
}
