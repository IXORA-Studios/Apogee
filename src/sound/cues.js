// When Apogee speaks: state changes on screen become sounds. One cue per change, never on a timer of its own.
// Interface: sheets and menus open and close. Events (stings): launch day begins, Go for launch, ten minutes out,
// holds and scrubs, liftoff, the outcome, a pass that is up, a craft acquired, a launch watched, ambient view.
import { uiSound, sting, liftoffHero, listening } from './engine';
import { launchById, readWatch, onLaunches } from '../sky/launches';

const seen = new Map();   // per launch: the last status we spoke for, so a cue never repeats
export function cues(prev, cur) {
  if (!prev || !cur) return;
  // sheets, menus, ambient view
  for (const k of ['sheetOpen', 'moreOpen', 'sndOpen', 'helpOpen']) if (!!prev[k] !== !!cur[k]) uiSound(cur[k] ? 'open' : 'close');
  if (!!prev.ambientOn !== !!cur.ambientOn) sting('whoosh');
  // watching a launch: the seal
  if (cur.watchN > prev.watchN) sting('seal');
  // a craft or a launch path acquired on the globe
  if (cur.osel && cur.osel !== prev.osel && cur.osel !== 'none' && cur.tab === 'orbit') sting('scan');
  // a watched launch takes over Now
  const pl = prev.ld && prev.ld.id, cl = cur.ld && cur.ld.id;
  if (cl && cl !== pl && !seen.has('ld:' + cl)) { seen.set('ld:' + cl, 1); sting('power'); }
  // the hero launch (the next one): Go, ten minutes out, hold, scrub, liftoff; and the ISS pass
  const a = prev.sndHero, b = cur.sndHero; if (!a || !b || a.id !== b.id) return;
  if (b.sky) { if (!a.sky) sting('scan'); if (b.up && !a.up) sting('glint'); return; }
  if (!b.next) return;
  const once = (k, fn) => { const key = b.id + ':' + k; if (seen.has(key)) return; seen.set(key, 1); fn(); };
  if (b.status !== a.status) {
    if (b.status === 'go') once('go', () => sting('go'));
    else if (b.status === 'hold') once('hold@' + Math.round(b.t0 / 6e4), () => uiSound('alert'));
    else if (b.status === 'scrub') once('scrub', () => uiSound('alert'));
  }
  if (a.rem > 600 && b.rem <= 600 && b.rem > 590 && (b.status === 'go' || b.status === 'conf')) once('t10', () => sting('spool'));
  if (!a.live && b.live && b.rem > -5) {
    const L = listening();
    if (L && L.id === String(b.id).replace(/^ll:/, '')) return;   // Listen to Launch already plays it
    once('liftoff', () => (b.watched ? liftoffHero(b.t0) : sting('lift')));
  }
}

// the outcome of a launch you watch, even if it isn't on screen: Success glints, a failure is a dark note
const last = {};
onLaunches(() => {
  const w = readWatch();
  for (const id in w) {
    const l = launchById(id); if (!l) continue;
    const was = last[id]; last[id] = l.status;
    if (was === undefined || was === l.status) continue;
    if (l.status === 'Success') sting('glint');
    else if (/Failure/.test(l.status || '')) uiSound('error');
  }
});
