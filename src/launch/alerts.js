// Watch-list notifications: runs from the always-mounted app lifecycle (src/proto/logic.js),
// honours each launch's moved and hold/scrub switches, keys hold and scrub alerts by episode,
// ignores small refinements under 10 minutes, and advances the watched baseline after alerts.
import { launchById, readWatch, setWatch, scrubOf } from '../sky/launches';
// @ts-ignore plain JS shared with the data job
import { eventTitle, SITE } from './ics.mjs';

const DONE = new Set(['Success', 'Failure', 'Partial Failure']);
const VAGUE = new Set(['WK', 'M', 'MON', 'Q1', 'Q2', 'Q3', 'Q4', 'QTR', 'H1', 'H2', 'Y', 'YEAR', 'FY', 'DEC']);
const DAYP = new Set(['DAY', 'AM', 'PM']);
const MOVE_THRESHOLD_MS = 10 * 60e3;

const fmtT = (ms, o = {}) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...o });
const fmtD = (ms, o = {}) => new Date(ms).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', ...o });

export function alertsEnabled() {
  try {
    return typeof Notification !== 'undefined' && Notification.permission === 'granted' && localStorage.getItem('apogee.notify') === '1';
  } catch {
    return false;
  }
}

export function checkWatchAlerts(now = Date.now()) {
  if (!alertsEnabled()) return 0;
  const w = readWatch();
  let sent = 0;

  for (const [id, x] of Object.entries(w)) {
    const l = launchById(id);
    if (!l) continue;

    const t = Date.parse(l.net);
    const baseMs = Date.parse(x.net || '');
    const firm = l.prec === 'SEC' || l.prec === 'MIN';
    const rem = t - now;
    const movedOn = x.nmoved !== false;
    const holdOn = x.nhold !== false;
    let fired = x.fired || {};
    let curNet = x.net;
    let curStatus = x.lastStatus !== undefined ? x.lastStatus : x.status;
    let holdEp = typeof x.holdEp === 'number' ? x.holdEp : 0;

    const fire = (k, body, extra = {}) => {
      if (fired[k]) return false;
      fired = { ...fired, [k]: now };
      if ('net' in extra) curNet = extra.net;
      if ('lastStatus' in extra) curStatus = extra.lastStatus;
      if ('holdEp' in extra) holdEp = extra.holdEp;
      setWatch(id, { fired, ...extra });
      sent++;
      try {
        if (navigator.serviceWorker && navigator.serviceWorker.ready) {
          Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => { setTimeout(no, 3000, new Error('no service worker')); })])   // without one, 'ready' never comes
            .then(r => r.showNotification(eventTitle(l), { body, tag: 'apogee-' + id + k, icon: 'apogee-icon-192.png', badge: 'apogee-icon-192.png', data: { url: SITE + '#launch/' + id } }))
            .catch(() => { try { new Notification(eventTitle(l), { body }); } catch { /* phones only allow it through the service worker */ } });
        } else {
          new Notification(eventTitle(l), { body });
        }
      } catch { /* not allowed */ }
      return true;
    };

    // Scrub / recycle outranks Hold everywhere: if scrubOf() sees a scrub or recycle, fire only the scrub alert.
    const sc = scrubOf(l, now);
    let scrubFired = false;
    if (sc) {
      const holdPatch = l.status === 'Hold' ? { holdEp: x.holdEp ?? holdEp } : {};
      if (holdOn) {
        const head = sc.why ? sc.why.replace(/\.$/, '') : (sc.kind === 'recycle' ? 'Recycled' : 'Stood down');
        const when = VAGUE.has(l.prec) || DAYP.has(l.prec) ? fmtD(t) : `${fmtD(t)} ${fmtT(t)}`;
        scrubFired = fire(`sc:${sc.was}:${sc.at}`, `${head} · next attempt NET ${when}`, { net: l.net, lastStatus: l.status, status: l.status, ...holdPatch });
      }
      if (!scrubFired && (curStatus !== l.status || (l.status === 'Hold' && x.holdEp == null))) {
        curStatus = l.status;
        setWatch(id, { lastStatus: l.status, status: l.status, ...holdPatch });
      }
    } else if (l.status === 'Hold') {
      // Plain Hold: keyed by episode (each entry into Hold increments holdEp; staying in Hold does not re-notify)
      if (curStatus !== 'Hold' || x.holdEp == null) {
        const nextEp = holdEp + 1;
        if (holdOn) {
          fire('hold:' + nextEp, 'Holding · a new time follows when the team sets it', { holdEp: nextEp, lastStatus: 'Hold', status: 'Hold', net: l.net });
        } else {
          holdEp = nextEp;
          curStatus = 'Hold';
          setWatch(id, { holdEp: nextEp, lastStatus: 'Hold', status: 'Hold' });
        }
      }
    } else if (curStatus !== l.status) {
      curStatus = l.status;
      setWatch(id, { lastStatus: l.status, status: l.status });
    }

    // Moved: only when the moved switch is on, the move is >= 10 min from the watched baseline, and not already covered by a scrub alert
    const curBaseMs = Date.parse(curNet || '');
    if (movedOn && !scrubFired && curNet && curNet !== l.net && isFinite(curBaseMs) && isFinite(t) && Math.abs(t - curBaseMs) >= MOVE_THRESHOLD_MS) {
      const body = VAGUE.has(l.prec) || DAYP.has(l.prec)
        ? `Moved: now no earlier than ${fmtD(t)}`
        : `Moved to ${fmtD(t)} ${fmtT(t)}`;
      fire('mv' + l.net, body, { net: l.net });
    }

    // Countdown, liftoff, and outcome reminders (existing wording)
    if (firm && l.status === 'Go' && rem < 3600e3 && rem > 3000e3) fire('1h' + l.net, `Liftoff in an hour, ${fmtT(t)}`, { net: l.net });
    if (firm && l.status === 'Go' && rem < 600e3 && rem > 0) fire('10m' + l.net, `Liftoff in 10 minutes${(l.vids || [])[0] ? ' · webcast is live' : ''}`, { net: l.net });
    if (l.status === 'In Flight' && isFinite(t) && now - t <= 2 * 3600e3) fire('lo' + l.net, 'Liftoff', { net: l.net });
    if (DONE.has(l.status)) fire('done', l.status === 'Success' ? 'Launch successful' : l.status === 'Failure' ? 'Launch failure' : 'Partial failure', { net: l.net });
  }
  return sent;
}
