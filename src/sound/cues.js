// When Apogee speaks: state changes on screen become sounds. One cue per change, never on a timer of its own.
// Interface: sheets and menus open and close. Events (stings): launch day begins, Go for launch, ten minutes out,
// holds and scrubs, liftoff, the outcome, a pass that is up, a craft acquired, a launch watched, ambient view.
import { uiSound, sting, liftoffHero, listening } from './engine';
import { launchById, readWatch, onLaunches, scrubOf } from '../sky/launches';

const seen = new Map();       // cues already spoken, keyed by launch + episode/attempt
const byLaunch = new Map();   // per launch ID: last known status, rem, t0, live, hold episode
const t0Key = t0 => Math.round(t0 / 6e4);
const once = (id, k, fn) => { const key = id + ':' + k; if (seen.has(key)) return; seen.set(key, 1); fn(); };
function scrubKeyFor(id, b) {
  if (b && b.scrubWas != null && b.scrubAt != null) return 'scrub@' + b.scrubWas + ':' + b.scrubAt;
  const rawId = String(id).replace(/^ll:/, '');
  const l = launchById(rawId);
  const sc = l ? scrubOf(l) : null;
  return sc ? 'scrub@' + sc.was + ':' + sc.at : 'scrub@' + t0Key(b ? b.t0 : 0);
}
function checkLaunchScrub(key) {
  const rawId = String(key).replace(/^ll:/, '');
  const l = launchById(rawId); if (!l) return;
  const sc = scrubOf(l); if (!sc) return;
  const st = byLaunch.get(key);
  if (st && st.status === 'scrub') return;
  if (st) st.status = 'scrub';
  once(key, 'scrub@' + sc.was + ':' + sc.at, () => uiSound('alert'));
}

export function cues(prev, cur) {
  if (!prev || !cur) return;
  // windows, the menu, ambient view (a menu that turns into its window makes no second sound; other windows speak for themselves, Pane.js)
  for (const k of ['plateOn', 'helpOpen']) if (!!prev[k] !== !!cur[k]) uiSound(cur[k] ? 'open' : 'close');
  if (!!prev.ambientOn !== !!cur.ambientOn) sting('whoosh');
  // watching a launch: the seal
  if (cur.watchN > prev.watchN) sting('seal');
  // a craft or a launch path acquired on the globe
  if (cur.osel && cur.osel !== prev.osel && cur.osel !== 'none' && cur.tab === 'orbit') sting('scan');
  // a watched launch takes over Now
  const pl = prev.ld && prev.ld.id, cl = cur.ld && cur.ld.id;
  if (cl && cl !== pl && !seen.has('ld:' + cl)) { seen.set('ld:' + cl, 1); sting('power'); }
  // the hero launch (the next one): Go, ten minutes out, hold, scrub, liftoff; and the ISS pass
  const a = prev.sndHero, b = cur.sndHero; if (!a && !b) return;
  if (b && b.sky) { if (!a || !a.sky) sting('scan'); if (b.up && !(a && a.up)) sting('glint'); return; }
  if (a && !a.sky && !byLaunch.has(a.id)) {
    byLaunch.set(a.id, { status: a.status, rem: a.rem, t0: a.t0, live: !!a.live, holdEp: a.status === 'hold' ? 1 : 0 });
  }
  if (a && b && a.id !== b.id && !a.sky) checkLaunchScrub(a.id);
  if (!b || !b.next) return;
  const prevSt = byLaunch.get(b.id) || null;
  const holdEp = prevSt
    ? (b.status === 'hold' && prevSt.status !== 'hold' ? prevSt.holdEp + 1 : prevSt.holdEp)
    : (b.status === 'hold' ? 1 : 0);
  const tk = t0Key(b.t0);
  if (prevSt) {
    const newAttempt = Math.abs(b.t0 - prevSt.t0) >= 2 * 3600e3;
    if (b.status === 'go' && (b.status !== prevSt.status || newAttempt)) once(b.id, 'go@' + tk, () => sting('go'));
    else if (b.status === 'hold' && b.status !== prevSt.status) once(b.id, 'hold#' + holdEp, () => uiSound('alert'));
    else if (b.status === 'scrub' && (b.status !== prevSt.status || newAttempt || !seen.has(b.id + ':' + scrubKeyFor(b.id, b)))) {
      once(b.id, scrubKeyFor(b.id, b), () => uiSound('alert'));
    }
    if (prevSt.rem > 600 && b.rem <= 600 && b.rem > 0 && (b.status === 'go' || b.status === 'conf')) {
      once(b.id, 't10@' + tk, () => sting('spool'));
    }
    if (!prevSt.live && b.live && b.rem > -5) {
      const L = listening();
      if (!L || L.id !== String(b.id).replace(/^ll:/, '')) {
        once(b.id, 'liftoff@' + tk, () => (b.watched ? liftoffHero(b.t0) : sting('lift')));
      }
    }
  }
  byLaunch.set(b.id, { status: b.status, rem: b.rem, t0: b.t0, live: !!b.live, holdEp });
}

// the outcome of a launch you watch, even if it isn't on screen: Success glints, a failure is a dark note;
// and a scrub cues for any tracked launch even when another launch takes over the hero
const last = {};
onLaunches(() => {
  for (const key of byLaunch.keys()) checkLaunchScrub(key);
  const w = readWatch();
  for (const id in w) {
    const l = launchById(id); if (!l) continue;
    const was = last[id]; last[id] = l.status;
    if (was === undefined || was === l.status) continue;
    if (l.status === 'Success') sting('glint');
    else if (/Failure/.test(l.status || '')) uiSound('error');
  }
});
