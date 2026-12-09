// Light, dark or follow the system. Light is the default; the choice stays on this device.
export type ThemePref = 'light' | 'dark' | 'auto';
const KEY = 'apogee.theme', mq = matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();
let pref: ThemePref = (() => { try { const v = localStorage.getItem(KEY); return v === 'dark' || v === 'auto' ? v : 'light'; } catch { return 'light'; } })();

export const themePref = () => pref;
export const isDark = () => pref === 'dark' || (pref === 'auto' && mq.matches);
export function setTheme(p: ThemePref) { pref = p; try { localStorage.setItem(KEY, p); } catch { /* fine */ } apply(); listeners.forEach(f => f()); }
export function onTheme(fn: () => void) { listeners.add(fn); return () => listeners.delete(fn); }
mq.addEventListener('change', () => { if (pref === 'auto') { apply(); listeners.forEach(f => f()); } });

// the window and title bar take the page colour too
function apply() {
  const dark = isDark(), m = document.querySelector('meta[name="theme-color"]');
  if (m) m.setAttribute('content', dark ? '#141617' : '#ece9e2');
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  document.documentElement.style.background = dark ? '#141617' : '#ece9e2';
}
apply();
