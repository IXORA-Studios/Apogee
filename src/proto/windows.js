// What the windows of the "…" menu hold. Their frame (head, lower edge, how they come and go) is in template.js, motion.js and plate.js.
// A window's title is the words of the menu row it came from: the row travels up and becomes it.
import { html } from './html.js';

const sound = v => html`<div style="font-size:13px;line-height:1.45;color:var(--ink2);margin:2px 0 4px">Every sound is IXORA’s own. The launch score plays only when you ask for it on launch day.</div>
<div style="border-bottom:1px solid var(--hair)"><button class="swrow" role="switch" aria-checked=${v.sndOn} onClick=${v.sndFlip} onPointerEnter=${v.sndSw.enter} onPointerLeave=${v.sndSw.leave} onPointerDown=${v.sndSw.down} onPointerUp=${v.sndSw.up} onFocus=${v.sndSw.enter} onBlur=${v.sndSw.leave} style="display:flex;align-items:center;gap:12px;width:100%;min-height:60px;padding:0;border:0;background:none;font:inherit;color:var(--ink);text-align:left;cursor:pointer"><span style="flex:1;font-size:15px">Play sounds</span><span class="swb"><canvas ref=${v.sndSw.ref} width="216" height="160" aria-hidden="true"></canvas></span></button></div>
<div role="radiogroup" aria-label="How loud" style="position:relative;display:flex;margin:10px -10px 4px;opacity:${v.sndDim ? .5 : 1};--land:${v.lvLand}">
${v.lvChips.map((l) => html`<button class="opt" role="radio" data-snd="none" aria-checked=${l.on} tabindex=${l.ti} onClick=${l.pick}><span class="rd" data-lit="1"><span class="pr spec"></span></span>${l.label}</button>`)}
<i class="bead" data-lit="1" style=${v.lvBead}></i>
</div>
<div style="display:flex;gap:12px;align-items:center;margin-top:14px"><span class="pfloor"><button class="raised key" data-lit="1" data-snd="confirm" onClick=${v.closePlate}>Done</button></span></div>`;

const about = v => html`<div style="font-size:13px;color:var(--ink2);margin:2px 0 4px">Launches and everything in orbit, live. A space tracker by IXORA.</div>
<div class="lkv xabk">
<div><span class="mono">Launches</span><span>Launch Library 2 by The Space Devs · ${v.aboutData.launches}</span></div>
<div><span class="mono">Orbits</span><span>CelesTrak · ${v.aboutData.orbits} · positions by SGP4 (satellite.js)</span></div>
<div><span class="mono">Crews</span><span>Launch Library 2 · who is aboard and what is docked, hourly</span></div>
<div><span class="mono">Earth</span><span>NASA Blue Marble and Black Marble</span></div>
<div><span class="mono">Sky</span><span>Stars from Hipparcos (XHIP) · Sun, Moon and planets worked out on your device</span></div>
<div><span class="mono">History</span><span>Starship record and station histories from the original Apogee</span></div>
<div><span class="mono">Type</span><span>Red Hat Display, Text and Mono · SIL Open Font License</span></div>
<div><span class="mono">Sound</span><span>All IXORA’s own</span></div>
<div><span class="mono">Version</span><span>${v.aboutData.build}</span></div>
</div>
<div class="mono" style="margin:16px 0 6px">Crash reports</div>
<div style="display:flex;align-items:center;gap:10px;border-bottom:1px solid var(--hair)"><button class="swrow" role="switch" aria-checked=${v.repOn} onClick=${v.repFlip} onPointerEnter=${v.enter} onPointerLeave=${v.leave} onPointerDown=${v.down} onPointerUp=${v.up} onFocus=${v.enter} onBlur=${v.leave} style="display:flex;align-items:center;gap:12px;flex:1;min-height:60px;padding:0;border:0;background:none;font:inherit;color:var(--ink);text-align:left;cursor:pointer"><span style="flex:1;font-size:15px">Send crash reports<span style="display:block;font-size:12px;color:var(--ink2)">When something breaks: the error, the page, the last few controls used (by name), and the app version, browser, system and device type. Never your location, watch list, searches or anything you type. Sent on Wi-Fi where the browser can tell, posted publicly on Apogee's GitHub.</span></span><span class="swb"><canvas ref=${v.ref} width="216" height="160" aria-hidden="true"></canvas></span></button></div>
<div class="mono" style="margin:16px 0 6px">Shortcuts</div>
<div class="lkv xabk">
<div><span class="mono">${v.aboutData.mac ? '⌘' : 'Ctrl'} K or /</span><span>Search everything</span></div>
<div><span class="mono">Esc</span><span>Close · leave ambient · clear the globe</span></div>
<div><span class="mono">+ − 0</span><span>Zoom the globe</span></div>
</div>
<div style="display:flex;gap:12px;align-items:center;margin-top:14px"><span class="pfloor"><button class="raised key" data-lit="1" data-snd="confirm" onClick=${v.closePlate}>Done</button></span></div>`;

const feedback = v => html`<div style="font-size:13px;line-height:1.45;color:var(--ink2);margin:2px 0 14px">What you write is posted publicly on Apogee's GitHub page, where IXORA reads it. Leave out anything personal, like your email, phone number or where you live.</div>
<div class="fbchips" role="radiogroup" aria-label="What is it?">${v.fbTopics.map((c) => html`<button class="lchip ${c.on === 'true' ? 'sunk on' : 'raised'}" data-lit="1" role="radio" aria-checked=${c.on} onClick=${c.pick}>${c.label}</button>`)}</div>
<textarea class="sunk fbta" aria-label="Your feedback" maxlength="2000" rows="6" placeholder="What would make Apogee better, or what went wrong?" value=${v.fbText} onInput=${v.fbInput}></textarea>
<div class="fbrow"><label class="fbchk"><input type="checkbox" checked=${v.fbDetails === 'true'} onChange=${v.fbToggleDetails}/><span>Include app details: version, browser, system, device type, page.</span></label><span class="mono">${v.fbCount}</span></div>
<div style="display:flex;gap:14px;align-items:center;margin-top:14px;flex-wrap:wrap"><span class="pfloor"><button class="raised key" data-lit="1" data-snd="confirm" disabled=${!v.fbCanSend} onClick=${v.fbSend}>${v.fbRelay ? (v.fbSent ? 'Sent' : 'Send') : 'Open on GitHub'}</button></span><span style="font-size:13px;color:var(--ink2)" role="status">${v.fbDone}</span></div>`;

const wing = v => html`<div style="font-size:13px;line-height:1.45;color:var(--ink2);margin:2px 0 4px">What you keep and the nights you were there stay on this device. Nobody else has them, so save a copy now and then.</div>
<div class="lkv xabk">
<div><span class="mono">Kept</span><span>${v.wing.things}</span></div>
<div><span class="mono">Nights</span><span>${v.wing.nights}</span></div>
<div><span class="mono">Last copy</span><span>${v.wing.last}</span></div>
</div>
${v.wing.canFollow ? html`<div style="display:flex;align-items:center;gap:10px;margin-top:8px;border-top:1px solid var(--hair);border-bottom:1px solid var(--hair)"><button class="swrow" role="switch" data-snd="none" aria-checked=${v.wing.follows ? 'true' : 'false'} onClick=${v.wing.flip} onPointerEnter=${v.wing.sw.enter} onPointerLeave=${v.wing.sw.leave} onPointerDown=${v.wing.sw.down} onPointerUp=${v.wing.sw.up} onFocus=${v.wing.sw.enter} onBlur=${v.wing.sw.leave} style="display:flex;align-items:center;gap:12px;flex:1;min-height:60px;padding:0;border:0;background:none;font:inherit;color:var(--ink);text-align:left;cursor:pointer"><span style="flex:1;font-size:15px">Keep the copy up to date<span style="display:block;font-size:12px;color:var(--ink2)">${v.wing.followNote}</span></span><span class="swb"><canvas ref=${v.wing.sw.ref} width="216" height="160" aria-hidden="true"></canvas></span></button></div>` : null}
${v.wing.forgets ? html`<div style="font-size:13px;line-height:1.45;color:var(--ink2);margin-top:12px">Safari may clear this after a week in which you don’t open Apogee. On the home screen it stays; that one has its own wing, so save a copy here and bring it back there.</div>` : null}
<div style="display:flex;gap:12px;align-items:center;margin-top:16px;flex-wrap:wrap"><span class="pfloor"><button class="raised key" data-lit="1" data-snd="confirm" disabled=${v.wing.empty} onClick=${v.wing.save}>${v.wing.saveWord}</button></span><button class="raised key lsec" data-lit="1" onClick=${v.wing.back}>${v.wing.backWord}</button><span class="vh" role="status">${v.wing.said}</span></div>`;

export const WINDOWS = {
  wing: { title: 'Your wing', ic: 'ic-keep', body: wing },
  snd: { title: 'Sound', ic: 'ic-sound', body: sound },
  fb: { title: 'Send feedback', ic: 'ic-note', body: feedback },
  about: { title: 'About & sources', ic: 'ic-info', body: about },
};
