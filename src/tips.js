// Glass tooltips for icon-only keys: any element with data-tip (or any icon-only button with an aria-label) shows its name on hover (after a short pause),
// on keyboard focus, or on a long press with a finger (the tap that ends a long press does not also press the key).
// One floating tip for the whole app, placed inside the app root so it takes the light or dark theme.

export function installTips(root) {
  if (!root) return () => {};
  const tip = document.createElement('div');
  tip.className = 'xtip glass'; tip.setAttribute('role', 'tooltip'); tip.setAttribute('aria-hidden', 'true');
  root.appendChild(tip);
  let cur = null, t = 0, pressT = 0, swallow = false, sx = 0, sy = 0;
  const place = el => {
    const r = el.getBoundingClientRect(), R = root.getBoundingClientRect();
    tip.textContent = el.getAttribute('data-tip') || el.getAttribute('aria-label') || '';
    tip.classList.add('on');
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let x = r.left - R.left + r.width / 2 - w / 2, y = r.bottom - R.top + 8;
    if (y + h > R.height - 8) y = r.top - R.top - h - 8;     // no room below (the tab bar): above
    x = Math.max(8, Math.min(R.width - w - 8, x));
    tip.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
  };
  const show = (el, delay) => { clearTimeout(t); cur = el; t = setTimeout(() => { if (cur === el && el.isConnected) place(el); }, delay); };
  const hide = () => { clearTimeout(t); cur = null; tip.classList.remove('on'); };
  // a key with a name but no words on it (an icon) gets its name as a tip too, so no icon-only control is a guess
  const iconOnly = el => !!el && !el.textContent.trim();
  const find = e => { const t = e.target; if (!t || !t.closest) return null; const d = t.closest('[data-tip]'); if (d) return d; const b = t.closest('button[aria-label], a[aria-label], [role="button"][aria-label]'); return iconOnly(b) ? b : null; };
  const over = e => { if (e.pointerType === 'touch') return; const el = find(e); if (el && el !== cur) show(el, 420); else if (!el && cur) hide(); };
  const focus = e => { const el = find(e); if (el && el.matches(':focus-visible')) show(el, 0); };
  const down = e => {
    const el = find(e); if (!el) { hide(); return; }
    if (e.pointerType !== 'touch') { hide(); return; }
    sx = e.clientX; sy = e.clientY; clearTimeout(pressT);
    pressT = setTimeout(() => { cur = el; place(el); swallow = true; }, 450);
  };
  const move = e => { if (pressT && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) { clearTimeout(pressT); pressT = 0; } };
  const up = () => { clearTimeout(pressT); pressT = 0; if (swallow) setTimeout(hide, 1400); };
  const click = e => { if (swallow) { swallow = false; e.preventDefault(); e.stopPropagation(); } else hide(); };
  const ctx = e => { if (find(e) && swallow) e.preventDefault(); };
  root.addEventListener('pointerover', over); root.addEventListener('pointerleave', hide); root.addEventListener('focusin', focus); root.addEventListener('focusout', hide);
  root.addEventListener('pointerdown', down); root.addEventListener('pointermove', move, { passive: true }); root.addEventListener('pointerup', up); root.addEventListener('pointercancel', up);
  root.addEventListener('click', click, true); root.addEventListener('contextmenu', ctx); root.addEventListener('scroll', hide, true);
  return () => {
    hide(); tip.remove();
    root.removeEventListener('pointerover', over); root.removeEventListener('pointerleave', hide); root.removeEventListener('focusin', focus); root.removeEventListener('focusout', hide);
    root.removeEventListener('pointerdown', down); root.removeEventListener('pointermove', move); root.removeEventListener('pointerup', up); root.removeEventListener('pointercancel', up);
    root.removeEventListener('click', click, true); root.removeEventListener('contextmenu', ctx); root.removeEventListener('scroll', hide, true);
  };
}
