// One piece of glass comes out of a key: the Pearl drop pours it out, a spring turns it from one shape into the next, and it goes
// back into the key it came from. The "…" menu and every window it opens are the same glass; motion.js says what happens when.
const EASE_DROP = 'cubic-bezier(.45,.05,.35,1)', EASE_FAST = 'cubic-bezier(.4,0,.2,1)', BACK = 1.8;   // BACK: how much faster it goes back than it came
const cl = x => (x < 0 ? 0 : x > 1 ? 1 : x), mix = (a, b, p) => a + (b - a) * p;

export const MORE_SQUASH_FRAMES = [
  { offset: 0, transform: 'scaleY(1)' },
  { offset: .25, transform: 'scaleY(.84) translateY(2px)' },
  { offset: .55, transform: 'scaleY(1.05)' },
  { offset: 1, transform: 'scaleY(1)' },
];

/** The Pearl drop's frames, from the key's box T to the glass's box F. The drop leaves the key on the glass's side: down, or up if the glass is above. */
export function buildPearlFrames(F, T, radius = '18px') {
  const tf = (x, y, w, h) => `translate(${x - F.left}px, ${y - F.top}px) scale(${w / F.width}, ${h / F.height})`;
  const cx = T.left + T.width / 2;
  if (F.top + F.height / 2 < T.top) {
    return [
      { offset: 0, transform: tf(T.left, T.top, T.width, T.height), borderRadius: '34%', opacity: 0 },
      { offset: .22, transform: tf(T.left + T.width * .12, T.top - T.height * .9, T.width * .76, T.height * 1.9), borderRadius: '50% 50% 45% 45% / 70% 70% 30% 30%', opacity: 1 },
      { offset: .42, transform: tf(cx - 16, T.top - 66, 32, 36), borderRadius: '50% 50% 50% 50% / 55% 55% 45% 45%', opacity: 1 },
      { offset: .64, transform: tf(F.left - 6, F.top + F.height * .14 - 8, F.width + 12, F.height * .86), borderRadius: '12%', opacity: 1 },
      { offset: .82, transform: tf(F.left + 3, F.top - F.height * .02 + 2, F.width - 6, F.height * 1.02), borderRadius: '7%', opacity: 1 },
      { offset: 1, transform: 'none', borderRadius: radius, opacity: 1 },
    ];
  }
  return [
    { offset: 0, transform: tf(T.left, T.top, T.width, T.height), borderRadius: '34%', opacity: 0 },
    { offset: .22, transform: tf(T.left + T.width * .12, T.top, T.width * .76, T.height * 1.9), borderRadius: '45% 45% 50% 50% / 30% 30% 70% 70%', opacity: 1 },
    { offset: .42, transform: tf(cx - 16, T.bottom + 30, 32, 36), borderRadius: '50% 50% 50% 50% / 45% 45% 55% 55%', opacity: 1 },
    { offset: .64, transform: tf(F.left - 6, F.top + 8, F.width + 12, F.height * .86), borderRadius: '12%', opacity: 1 },
    { offset: .82, transform: tf(F.left + 3, F.top - 2, F.width - 6, F.height * 1.02), borderRadius: '7%', opacity: 1 },
    { offset: 1, transform: 'none', borderRadius: radius, opacity: 1 },
  ];
}

function makePearl(F, glass) {
  const el = document.createElement('div');
  el.className = F.width > 320 ? 'xpearl big' : 'xpearl';
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = `left:${F.left}px;top:${F.top}px;width:${F.width}px;height:${F.height}px`;
  el.appendChild(document.createElement('i'));
  glass.parentNode.insertBefore(el, glass);
  return el;
}
const radiusOf = glass => { try { return getComputedStyle(glass).borderTopLeftRadius || '18px'; } catch (e) { return '18px'; } };
const partEnd = n => Math.max(980, n ? 620 + Math.min(n - 1, 8) * 35 + 260 : 980);

/** Pours the glass out of its key: a drop falls, spreads into the glass, and the parts follow from the top. Null if there is nothing to see. */
export function pour(glass, key, parts) {
  const F = glass.getBoundingClientRect(), T = key ? key.getBoundingClientRect() : F; if (!F.width || !F.height) return null;
  const pearl = makePearl(F, glass);
  const fade = pearl.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, delay: 760, fill: 'forwards' });
  const rows = parts.map((el, i) => el.animate(
    [{ opacity: 0, transform: 'translateY(6px)', pointerEvents: 'none' }, { opacity: 1, transform: 'none', pointerEvents: 'auto' }],
    { duration: 260, delay: 620 + Math.min(i, 8) * 35, easing: EASE_FAST, fill: 'both' }));
  const all = [pearl.animate(buildPearlFrames(F, T, radiusOf(glass)), { duration: 820, easing: EASE_DROP, fill: 'both' }), fade,
    ...(key && key.animate ? [key.animate(MORE_SQUASH_FRAMES, { duration: 520, easing: EASE_FAST })] : []),
    glass.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 600, easing: EASE_FAST, fill: 'both' }), ...rows];
  return { pearl, fade, rows, all, end: partEnd(parts.length) };
}

/** The same film backwards, a little faster: from the glass as it stands (a finger may have moved it) into the key. */
export function pourBack(glass, key, parts) {
  const F = glass.getBoundingClientRect(), T = key ? key.getBoundingClientRect() : F; if (!F.width || !F.height) return null;
  const pearl = makePearl(F, glass), end = partEnd(parts.length);
  const rev = (el, frames, duration, delay, easing, fill = 'both') => { const a = el.animate(frames, { duration, delay: Math.max(0, end - (delay + duration)), easing, direction: 'reverse', fill }); a.playbackRate = BACK; return a; };
  const all = [rev(pearl, buildPearlFrames(F, T, radiusOf(glass)), 820, 0, EASE_DROP), rev(pearl, [{ opacity: 1 }, { opacity: 0 }], 220, 760, 'linear', 'backwards'),
    rev(glass, [{ opacity: 0 }, { opacity: 1 }], 260, 600, EASE_FAST), ...parts.map((el, i) => rev(el, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], 260, 620 + Math.min(i, 8) * 35, EASE_FAST)),
    ...(key && key.animate ? [rev(key, MORE_SQUASH_FRAMES, 520, 0, EASE_FAST, 'none')] : [])];
  return { pearl, all, end: end / BACK };
}

/** Turns a pour round while it is still running. Returns how long the way back takes, in ms. */
export function turnBack(p) {
  // the rows' own pointer-events would beat the rule that makes a closing menu's rows inert
  p.rows.forEach(a => { try { a.effect && a.effect.setKeyframes && a.effect.setKeyframes([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }]); } catch (e) { /* fine */ } });
  let far = 0; p.all.forEach(a => { try { far = Math.max(far, Number(a.currentTime) || 0); a.playbackRate = -BACK; } catch (e) { /* fine */ } });
  return far / BACK;
}

let pressed = null;
if (typeof window !== 'undefined') window.addEventListener('click', e => { const el = e.target && e.target.closest && e.target.closest('button,a,[role="button"]'); pressed = el ? { el, t: performance.now() } : null; }, true);
/** The key that was pressed just now (finger, mouse or keyboard): what a new window comes out of. */
export const lastPressed = () => (pressed && pressed.el.isConnected && performance.now() - pressed.t < 1500 ? pressed.el : null);

/** Where a window of w x h opens for the key at K on a page of W x H: under the key, else over it, else beside its middle; its near edge in line with the key. */
export function place(K, W, H, w, h, { top = 62, bottom = 20, side = 20 } = {}) {
  const to = (a, x, b) => Math.max(a, Math.min(b, x)), hi = Math.max(top, H - bottom - h), x = to(side, K.left + K.width / 2 < W / 2 ? K.left - 10 : K.left + K.width + 10 - w, Math.max(side, W - side - w));
  const under = K.top + K.height + 10, over = K.top - 10 - h; return { x: Math.round(x), y: Math.round(under >= top && under <= hi ? under : over >= top && over <= hi ? over : to(top, K.top + K.height / 2 - h / 2, hi)) };
}

/** One number on a spring. to() may be called at any time: it goes on from where it is, as fast as it is going, so nothing ever jumps. */
export function spring(on, { k = 240, z = .86, x = 0 } = {}) {
  let v = 0, t = x, raf = 0, last = 0, then = null; const c = 2 * z * Math.sqrt(k);
  const tick = now => {
    let dt = Math.max(0, Math.min(.05, (now - last) / 1000)); last = now; const n = Math.max(1, Math.ceil(dt / .004)); dt /= n;
    for (let i = 0; i < n; i++) { v += (-k * (x - t) - c * v) * dt; x += v * dt; }
    if (Math.abs(x - t) < .001 && Math.abs(v) < .02) { x = t; v = 0; raf = 0; on(x); const f = then; then = null; f && f(); return; }
    on(x); raf = requestAnimationFrame(tick);
  };
  return { get x() { return x; }, get target() { return t; }, to(target, f) { t = target; then = f; if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }, stop() { cancelAnimationFrame(raf); raf = 0; then = null; } };
}

/** Everything that moves while the glass turns from a menu into the window of one of its rows. set(p): 0 the menu, 1 the window; the glass
 *  itself may swing a little past either end. Parts are scrubbed animations, so nothing is left behind in any element's own style. */
export function morph(glass, menu, row, win, A, B) {
  const L = [], T = 1000, add = (el, frames, from, to, easing = 'ease-out') => { if (!el || !el.animate) return; const a = el.animate(frames, { delay: from * T, duration: Math.max(1, (to - from) * T), easing, fill: 'both' }); a.pause(); L.push(a); };
  const box = el => el && el.getBoundingClientRect(), rows = [...menu.children], at = rows.indexOf(row), ridden = [];
  // the pressed row's words and picture travel to the head and become the window's title and its way back
  const ride = (from, to) => { const f = box(from), t = box(to); if (!f || !t || !f.width || !t.width) return; const s = f.height / t.height, dx = f.left - t.left, dy = f.top - t.top;
    for (const el of [from, to]) { el.style.transformOrigin = '0 0'; ridden.push(el); }
    add(to, [{ transform: `translate(${dx}px,${dy}px) scale(${s})` }, { transform: 'none' }], 0, 1, 'linear'); add(to, [{ opacity: 0 }, { opacity: 1 }], .02, .4);
    add(from, [{ transform: 'none' }, { transform: `translate(${-dx}px,${-dy}px) scale(${1 / s})` }], 0, 1, 'linear'); add(from, [{ opacity: 1 }, { opacity: 0 }], .1, .42); };
  ride(row && row.querySelector('.xlt'), win.querySelector('.xwt')); ride(row && row.querySelector('svg'), win.querySelector('.xwk'));
  add(row && row.querySelector('.xsub'), [{ opacity: 1 }, { opacity: 0 }], 0, .12);
  rows.forEach((el, i) => { if (el !== row) add(el, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateY(${i < at ? -8 : 8}px)` }], 0, .17, 'linear'); });
  add(row, [{}, { backgroundColor: 'transparent', boxShadow: '0 0 0 transparent' }], 0, .12, 'linear');
  // the title draws the window's text up behind it: a line shows once the title has gone past, the ones below the row first
  const tl = box(win.querySelector('.xwt')), fl = box(row && row.querySelector('.xlt')) || tl, way = Math.max(1, fl.top - tl.top); let n = 0;
  for (const el of win.querySelectorAll('.xwb>:not(.lkv),.xwb>.lkv>*')) { const y = el.getBoundingClientRect().top, f = Math.min(.92, Math.max(.34 + .03 * Math.min(6, n++), (fl.top + 30 - y) / way)); add(el, [{ opacity: 0, transform: 'translateY(12px)' }, {}], f, Math.min(1, f + .3)); }
  add(win.querySelector('.xwx'), [{ opacity: 0, transform: 'scale(.4)' }, {}], .45, .85); add(glass.querySelector('.xwf'), [{ opacity: 0 }, {}], .6, 1);
  const r0 = A.radius || 18, r1 = B.radius || 24;
  return {
    set(p) { const s = glass.style, q = cl(p); s.width = mix(A.w, B.w, p) + 'px'; s.height = mix(A.h, B.h, p) + 'px'; s.right = mix(A.r, B.r, p) + 'px'; s.borderRadius = mix(r0, r1, q) + 'px'; for (const a of L) a.currentTime = q * T; },
    end() { for (const a of L) { try { a.cancel(); } catch (e) { /* fine */ } } glass.style.cssText = ''; for (const el of ridden) el.style.transformOrigin = ''; },
  };
}
