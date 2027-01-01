// Settings and messages: sound, home location, data age, toasts, ambient view.
// Mixed into Logic (logic.js): `this` is the app.
import { getHome, askHome, HOME_WHY } from '../sky/passes';
import { settings as sndS, setSettings as sndSet, uiSound } from '../sound/engine';

import { readBook, nights } from '../keep/store';
import { saveCopy, openCopy, lastCopy, canFollow, following, startFollowing, stopFollowing, catchUp, safariForgets } from '../keep/copy';
import { sendFeedback, canSend, reportsOn, setReportsOn, scrub, pageOf, crumb } from '../report';

export default {
  // Send feedback: what the person types, posted publicly on the repo's Issues (the sheet says so)
  fbVals() {
    const st = this.state, text = st.fbText || '', n = text.trim().length, topic = st.fbTopic || 'idea';
    const withDetails = st.fbDetails !== false;
    const ghUrl = () => 'https://github.com/IXORA-Studios/Apogee/issues/new?' + new URLSearchParams({
      title: '[feedback · ' + topic + '] ' + scrub(text.trim().split('\n')[0], 80, 'feedback'),
      body: scrub(text.trim(), 2000, 'feedback') + (withDetails ? '\n\n(from Apogee · ' + pageOf(location.hash) + ')' : ''),
      labels: 'feedback',
    }).toString();
    return {
      openFb: () => this.openFb(),
      fbText: text, fbInput: e => this.setState({ fbText: e.target.value.slice(0, 2000), fbDone: '', fbSent: false }), fbCount: n + ' / 2000', fbCanSend: n >= 3,
      fbTopics: [['idea', 'Idea'], ['bug', 'Something\u2019s wrong'], ['other', 'Other']].map(([k, l]) => ({ label: l, on: topic === k ? 'true' : 'false', pick: () => this.setState({ fbTopic: k }) })),
      fbDetails: withDetails ? 'true' : 'false', fbToggleDetails: () => this.setState({ fbDetails: st.fbDetails === false }),
      fbRelay: canSend(), fbSent: !!st.fbSent, fbDone: st.fbDone || '',
      fbSend: async () => {
        if (this._fbSending) return;
        if (!canSend()) { open(ghUrl(), '_blank', 'noopener'); this.setState({ fbDone: 'Opened on GitHub: post it there to send it.' }); return; }
        const sentText = text;
        this._fbSending = true;
        let r;
        try {
          r = await sendFeedback(sentText, topic, withDetails);
        } finally {
          this._fbSending = false;
        }
        if (r === 'empty') return;
        const unchanged = (this.state.fbText || '') === sentText;
        if (r === 'failed') {
          if (unchanged) this.setState({ fbDone: "Couldn't send. Your text is still here, so you can try again later.", fbSent: false });
          this.say("Feedback couldn't be sent. Your text is still in the box.");
          return;
        }
        const next = {
          fbDone: r === 'sent' ? '' : 'Saved. It sends when you\u2019re back online.',
          fbSent: r === 'sent' && unchanged,
        };
        if (unchanged) next.fbText = '';
        this.setState(next);
        this.say(r === 'sent' ? 'Feedback sent. Thank you.' : 'Feedback saved; it sends when you\u2019re online.');
      },
      repOn: reportsOn() ? 'true' : 'false', repFlip: () => { setReportsOn(!reportsOn()); this.forceUpdate(); }, ...this.swH('rep'),
    };
  },
  // Your wing: how much is in it, and the copy of it that a person can save and bring back. Results show on the key that was pressed
  wingVals() {
    const b = readBook(), things = Object.keys(b.fav).length, n = nights(b), there = n.filter(x => x.there).length, many = (k, one, more) => `${k} ${k === 1 ? one : more}`, st = this.state;
    const base = { wing: null, openWing: () => this.openWing(), wingSub: things || n.length ? [things && `${things} kept`, n.length && many(n.length, 'night', 'nights')].filter(Boolean).join(', ') : 'What you keep, and a copy of it' };
    if (st.win !== 'wing') return base;
    const c = lastCopy(), f = following(), late = (k, word, said = word) => { clearTimeout(this._wgT); this.setState({ [k]: word, wgSaid: said }); this._wgT = setTimeout(() => this.setState({ wgSave: '', wgBack: '', wgSaid: '' }), 4000); };
    return { ...base, wing: {
      things: things ? many(things, 'thing', 'things') : 'Nothing yet', nights: n.length ? many(n.length, 'launch followed', 'launches followed') + (there ? `, there for ${there}` : '') : 'None yet', empty: !things && !n.length,
      last: c ? new Date(c.at).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) + (c.fresh ? ', nothing new since' : ', changed since') : 'Never',
      canFollow: canFollow(), follows: !!f, sw: this.swH('wing'), followNote: !f ? 'Apogee writes the same file after every change' : f.waits ? 'The browser wants to be asked again: press Save a copy' : f.name, forgets: safariForgets(),
      flip: async () => { if (f) { await stopFollowing(); uiSound('off'); } else { const r = await startFollowing(); uiSound(r === 'ok' ? 'on' : r === 'no' ? 'off' : 'error'); if (r === 'failed') this.say('That file can’t be written. Try another folder.'); } this.forceUpdate(); },
      saveWord: st.wgSave || 'Save a copy', backWord: st.wgBack || 'Bring it back', said: st.wgSaid || '',
      save: async () => { if (f && f.waits ? await catchUp() : (await saveCopy()) === 'ok') late('wgSave', 'Saved', 'Copy saved'); },
      back: () => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.onchange = async () => { const r = i.files && i.files[0] ? await openCopy(i.files[0]) : null;
        if (!r) return late('wgBack', 'Not a wing', 'That file isn’t a copy of a wing'); if (r.ok !== 'ok') return late('wgBack', r.ok === 'full' ? 'No room left' : 'Can’t save here');
        const k = r.things + r.nights; late('wgBack', k ? `${k} came back` : 'All here already', k ? [r.things && many(r.things, 'thing', 'things'), r.nights && many(r.nights, 'night', 'nights')].filter(Boolean).join(' and ') + ' came back' : 'Everything in that copy is already here'); }; i.click(); },
    } };
  },
  soundVals() {
    const st = this.state, S = sndS(), lv = ['Soft', 'Medium', 'Full'], lvd = Math.abs(S.level - (st.lvFrom ?? S.level)), ldur = this.reduce ? 0 : Math.min(.42, .18 + .1 * lvd), SC = 'cubic-bezier(.45,.05,.35,1)';
    return {
      openSnd: () => this.openSnd(), sndSub: S.on ? 'On · ' + lv[S.level].toLowerCase() : 'Off', sndOn: S.on ? 'true' : 'false', sndFlip: () => sndSet({ on: !S.on }), sndSw: this.swH('snd'),
      // a level says how loud it is: its own sound comes after the change (and only then)
      lvChips: lv.map((l, i) => ({ label: l, on: S.level === i ? 'true' : 'false', ti: S.level === i ? '0' : '-1', pick: () => { if (i !== S.level) this.setState({ lvFrom: S.level, lvN: (st.lvN || 0) + 1 }); sndSet({ on: true, level: i }); uiSound('press'); } })),
      lvBead: 'left: calc(' + S.level + ' * 100% / 3 + 13px); top: 14px; transition: left ' + ldur.toFixed(2) + 's ' + SC + '; animation: ' + (st.lvN ? (st.lvN % 2 ? 'beadA' : 'beadB') + ' ' + ldur.toFixed(2) + 's ' + SC : 'none'), lvLand: (ldur * .8).toFixed(2) + 's',
      sndDim: !S.on
    };
  },
  // one way to set home from every entry point: say that it's asking, then what happened (the browser's own prompt may be all the user sees otherwise)
  homeFlow(at) { if (this.homeAsking) return; this.homeAsking = true; this.say('Finding your location\u2026', 15000, at); return askHome().then(r => { this.homeAsking = false; if (r === 'ok') { const h = getHome(); this.say('Home set' + (h ? ' \u00b7 ' + Math.abs(h.lat).toFixed(1) + '\u00b0' + (h.lat >= 0 ? 'N' : 'S') + ' ' + Math.abs(h.lon).toFixed(1) + '\u00b0' + (h.lon >= 0 ? 'E' : 'W') : '') + '. Passes over you are on.', 2800, at); } else this.say(HOME_WHY[r], 6000, at); return r; }, err => { this.homeAsking = false; throw err; }); },
  // how old a data file is, said plainly on the page that shows it; past `staleMin` it is marked, and sample data always is
  ageOf(at, staleMin, src) {
    const ms = Date.parse(at || ''); if (!isFinite(ms)) return { t: 'not loaded', stale: 'true' };
    if (src === 'fixture') return { t: 'sample data, not live', stale: 'true' };
    const m = Math.max(0, Math.round((Date.now() - ms) / 60e3)), t = m < 2 ? 'updated just now' : m < 60 ? 'updated ' + m + ' min ago' : m < 48 * 60 ? 'updated ' + Math.round(m / 60) + ' h ago' : 'updated ' + Math.round(m / 1440) + ' days ago';
    return { t: m > staleMin ? t + ' \u00b7 may be out of date' : t, stale: m > staleMin ? 'true' : 'false' };
  },
  say(t, ms = 2800, at = '') { if (/n\u2019t|n't|\bno\b|not |failed|blocked|couldn/i.test(t)) uiSound('error'); clearTimeout(this.nt); this.setState({ note: t, noteAt: at }); this.nt = setTimeout(() => this.setState({ note: '' }), ms); },
  async enterAmb() { this.needTex(); this.setState({ amb: true, idle: false }); setTimeout(() => this.poke(), 0); try { if (this.rootEl && this.rootEl.requestFullscreen) await this.rootEl.requestFullscreen(); } catch (e) {} try { if (navigator.wakeLock) this.wake = await navigator.wakeLock.request('screen'); } catch (e) {} },
  exitAmb() { clearTimeout(this.idT); this.setState({ amb: false, idle: false }); try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) {} this.releaseWake(); },
  releaseWake() { try { this.wake && this.wake.release(); } catch (e) {} this.wake = null; },
};
