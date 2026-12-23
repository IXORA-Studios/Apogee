// Settings and messages: sound, home location, data age, toasts, ambient view.
// Mixed into Logic (logic.js): `this` is the app.
import { getHome, askHome, HOME_WHY } from '../sky/passes';
import { settings as sndS, setSettings as sndSet, preview as sndPreview, uiSound, hoverSound } from '../sound/engine';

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
      fbOpen: !!(st.fb || st.fbClosing), fbIn: !!st.fbIn, fbClosing: !!st.fbClosing, fbPanelRef: this.sheetPanelRef('fb'), fbScrimRef: this.sheetScrimRef('fb'), openFb: () => this.openFb(), closeFb: () => this.closeFb(),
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
  soundVals() {
    const st = this.state, S = sndS(), set = p => sndSet(p);
    const rows = [['on', 'Sound', 'Everything Apogee plays', null], ['ui', 'Interface', 'Keys, switches and detents. Quiet, and it follows your phone\u2019s silent switch.', 'ui'],
      ['events', 'Events', 'Launch day, Go for launch, ten minutes out, holds, liftoff and the outcome.', 'events'], ['launch', 'Listen to Launch', 'The launch and its score on the real clock, when you ask for it on launch day.', 'launch'],
      ['silent', 'Play through silent mode', 'Only during Listen to Launch. Everything else follows the silent switch.', null], ['mono', 'Mono audio', 'Both sides get the same sound: one earbud, or hearing differences.', null]]
      .concat('vibrate' in navigator ? [['haptics', 'Haptics', 'A light tick on switches and flight events.', null]] : [])
      .map(([k, label, desc, pv]) => ({ key: k, label, desc, on: (k === 'on' ? S.on : S.on && S[k]) ? 'true' : 'false', dim: k !== 'on' && !S.on, flip: () => set(k !== 'on' && !S.on ? { on: true, [k]: true } : { [k]: !S[k] }), pv: pv ? () => sndPreview(pv) : null, pvLabel: 'Play a sample of ' + label, ...this.swH('snd.' + k) }));
    const lv = ['Soft', 'Medium', 'Full'], lvd = Math.abs(S.level - (st.lvFrom ?? S.level)), ldur = this.reduce ? 0 : Math.min(.42, .18 + .1 * lvd), SC = 'cubic-bezier(.45,.05,.35,1)';
    const modes = [['score', 'With the score'], ['seq', 'Machines only']], mi = S.launchMode === 'seq' ? 1 : 0;
    return {
      sndOpen: !!st.snd, openSnd: () => { this.closeMore({ returnFocus: false }); this.setState({ snd: true }); }, closeSnd: () => this.setState({ snd: false }), sndSub: S.on ? 'On · ' + lv[S.level].toLowerCase() : 'Off', sndRows: rows,
      lvChips: lv.map((l, i) => ({ label: l, on: S.level === i ? 'true' : 'false', ti: S.level === i ? '0' : '-1', pick: () => { if (i !== S.level) { this.setState({ lvFrom: S.level, lvN: (st.lvN || 0) + 1 }); set({ level: i }); } } })),
      lvBead: 'left: calc(' + S.level + ' * 100% / 3 + 13px); top: 14px; transition: left ' + ldur.toFixed(2) + 's ' + SC + '; animation: ' + (st.lvN ? (st.lvN % 2 ? 'beadA' : 'beadB') + ' ' + ldur.toFixed(2) + 's ' + SC : 'none'), lvLand: (ldur * .8).toFixed(2) + 's',
      hoverChips: (window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches) ? [['hum', 'Hum'], ['glass', 'Glass'], ['breath', 'Air'], ['off', 'Off']].map(([k, l]) => ({ label: l, on: (S.hover || 'hum') === k ? 'true' : 'false', ti: (S.hover || 'hum') === k ? '0' : '-1', pick: () => { set({ hover: k }); if (k !== 'off') hoverSound(k, true); } })) : null,
      modeChips: modes.map(([k, l], i) => ({ label: l, on: mi === i ? 'true' : 'false', ti: mi === i ? '0' : '-1', pick: () => { if (k !== S.launchMode) { this.setState({ mdN: (st.mdN || 0) + 1 }); set({ launchMode: k }); } } })),
      mdBead: 'left: calc(' + mi + ' * 100% / 2 + 13px); top: 14px; transition: left .24s ' + SC + '; animation: ' + (st.mdN ? (st.mdN % 2 ? 'beadA' : 'beadB') + ' .24s ' + SC : 'none'),
      sndDim: !S.on
    };
  },
  // one way to set home from every entry point: say that it's asking, then what happened (the browser's own prompt may be all the user sees otherwise)
  homeFlow() { if (this.homeAsking) return; this.homeAsking = true; this.say('Finding your location\u2026', 15000); return askHome().then(r => { this.homeAsking = false; if (r === 'ok') { const h = getHome(); this.say('Home set' + (h ? ' \u00b7 ' + Math.abs(h.lat).toFixed(1) + '\u00b0' + (h.lat >= 0 ? 'N' : 'S') + ' ' + Math.abs(h.lon).toFixed(1) + '\u00b0' + (h.lon >= 0 ? 'E' : 'W') : '') + '. Passes over you are on.'); } else this.say(HOME_WHY[r], 6000); return r; }, err => { this.homeAsking = false; throw err; }); },
  // how old a data file is, said plainly on the page that shows it; past `staleMin` it is marked, and sample data always is
  ageOf(at, staleMin, src) {
    const ms = Date.parse(at || ''); if (!isFinite(ms)) return { t: 'not loaded', stale: 'true' };
    if (src === 'fixture') return { t: 'sample data, not live', stale: 'true' };
    const m = Math.max(0, Math.round((Date.now() - ms) / 60e3)), t = m < 2 ? 'updated just now' : m < 60 ? 'updated ' + m + ' min ago' : m < 48 * 60 ? 'updated ' + Math.round(m / 60) + ' h ago' : 'updated ' + Math.round(m / 1440) + ' days ago';
    return { t: m > staleMin ? t + ' \u00b7 may be out of date' : t, stale: m > staleMin ? 'true' : 'false' };
  },
  say(t, ms = 2800) { if (/n\u2019t|n't|\bno\b|not |failed|blocked|couldn/i.test(t)) uiSound('error'); clearTimeout(this.nt); this.setState({ note: t }); this.nt = setTimeout(() => this.setState({ note: '' }), ms); },
  async enterAmb() { this.needTex(); this.setState({ amb: true, idle: false }); setTimeout(() => this.poke(), 0); try { if (this.rootEl && this.rootEl.requestFullscreen) await this.rootEl.requestFullscreen(); } catch (e) {} try { if (navigator.wakeLock) this.wake = await navigator.wakeLock.request('screen'); } catch (e) {} },
  exitAmb() { clearTimeout(this.idT); this.setState({ amb: false, idle: false }); try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) {} this.releaseWake(); },
  releaseWake() { try { this.wake && this.wake.release(); } catch (e) {} this.wake = null; },
};
