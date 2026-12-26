// Pictures into graphics memory a strip at a time, one strip a frame: a large picture in one go holds the whole app up for a tenth of a second or more.
const frame = () => new Promise(r => { const t = setTimeout(r, 60); requestAnimationFrame(() => { clearTimeout(t); r(); }); });
const PLAIN = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' };
export const bitmap = async url => { const r = await fetch(url); if (!r.ok) throw new Error('picture ' + r.status); return createImageBitmap(await r.blob(), PLAIN); };
/**
 * src: an ImageBitmap or a loaded image; o: { ifmt, fmt, x, y, w, h: the part of it, tw, th: the size to store (smaller than the part to shrink it),
 * mip, wrap, unit: a texture unit nobody else uses, alive(): false stops it }. Returns the texture, or null when stopped.
 */
export async function strips(gl, src, o) {
  const sw = src.naturalWidth || src.width, sh = src.naturalHeight || src.height, x = o.x || 0, y = o.y || 0, w = o.w || sw, h = o.h || sh, tw = o.tw || w, th = o.th || h, rows = Math.max(16, Math.min(th, Math.round(1.1e6 / tw / 16) * 16)), k = h / th, alive = o.alive || (() => true), unit = gl.TEXTURE0 + (o.unit ?? 15);
  const t = gl.createTexture(); gl.activeTexture(unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, o.mip ? Math.floor(Math.log2(Math.max(tw, th))) + 1 : 1, o.ifmt, tw, th);
  for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, o.mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, o.wrap || gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
  const an = o.mip && gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, o.mip === true ? 4 : o.mip);
  for (let r = 0; r < th; r += rows) {
    const n = Math.min(rows, th - r), part = await createImageBitmap(src, x, y + Math.round(r * k), w, Math.round(n * k), tw === w && th === h ? PLAIN : { ...PLAIN, resizeWidth: tw, resizeHeight: n, resizeQuality: 'medium' });
    if (!alive() || gl.isContextLost()) { part.close(); gl.deleteTexture(t); return null; }
    gl.activeTexture(unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, r, tw, n, o.fmt, gl.UNSIGNED_BYTE, part); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL); part.close(); await frame(); if (!alive()) { gl.deleteTexture(t); return null; }
  }
  if (o.mip) { gl.activeTexture(unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); await frame(); if (!alive()) { gl.deleteTexture(t); return null; } }
  return t;
}
