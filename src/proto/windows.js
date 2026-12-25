// What the windows of the "…" menu hold. Their frame (head, lower edge, how they come and go) is in template.js, motion.js and plate.js.
// A window's title is the words of the menu row it came from: the row travels up and becomes it.
import { html } from './html.js';

const sound = v => html`<div style="font-size:13px;color:var(--ink2);margin:2px 0 4px">Every sound is IXORA’s own: machinery, synthesis and the launch score. Nothing plays until you tap.</div>
${v.sndRows.map((a, i) => html`<div style="display:flex;align-items:center;gap:10px;border-bottom:1px solid rgba(36,48,44,.1);opacity:${a.dim ? .5 : 1}"><button class="swrow" role="switch" aria-checked=${a.on} onClick=${a.flip} onPointerEnter=${a.enter} onPointerLeave=${a.leave} onPointerDown=${a.down} onPointerUp=${a.up} onFocus=${a.enter} onBlur=${a.leave} style="display:flex;align-items:center;gap:12px;flex:1;min-height:60px;padding:0;border:0;background:none;font:inherit;color:var(--ink);text-align:left;cursor:pointer"><span style="flex:1;font-size:15px">${a.label}<span style="display:block;font-size:12px;color:var(--ink2)">${a.desc}</span></span><span class="swb"><canvas ref=${a.ref} width="216" height="160" aria-hidden="true"></canvas></span></button>${a.pv ? html`<button class="lens" data-lit="1" data-snd="none" aria-label=${a.pvLabel} title=${a.pvLabel} onClick=${a.pv}><span class="pr spec"></span><span class="gl"><svg class="hi" width="16" height="16" aria-hidden="true"><use href="#ic-play"></use></svg><svg class="ink" width="16" height="16" aria-hidden="true"><use href="#ic-play"></use></svg></span></button>` : null}</div>
${i === 0 ? html`<div style="padding:12px 0 4px;border-bottom:1px solid rgba(36,48,44,.1);opacity:${v.sndDim ? .5 : 1}"><div id="lvq" style="font-size:15px">Level</div>
<div role="radiogroup" aria-labelledby="lvq" style="position:relative;display:flex;margin:6px -10px 8px;--land:${v.lvLand}">
${v.lvChips.map((l) => html`<button class="opt" role="radio" aria-checked=${l.on} tabindex=${l.ti} onClick=${l.pick}><span class="rd" data-lit="1"><span class="pr spec"></span></span>${l.label}</button>`)}
<i class="bead" data-lit="1" style=${v.lvBead}></i>
</div></div>` : null}
${a.key === 'ui' && v.hoverChips ? html`<div style="padding:10px 0 8px;border-bottom:1px solid rgba(36,48,44,.1);opacity:${v.sndDim ? .5 : 1}"><div id="hvq" style="font-size:15px">On hover<span style="display:block;font-size:12px;color:var(--ink2)">A soft sound when the pointer finds a button. Mouse and trackpad only.</span></div>
<div role="radiogroup" aria-labelledby="hvq" class="hvrow" data-hum="off">${v.hoverChips.map((c) => html`<button class="lchip ${c.on === 'true' ? 'sunk on' : 'raised'}" data-lit="1" role="radio" aria-checked=${c.on} tabindex=${c.ti} onClick=${c.pick}>${c.label}</button>`)}</div></div>` : null}
${a.key === 'launch' ? html`<div style="padding:4px 0 4px;border-bottom:1px solid rgba(36,48,44,.1);opacity:${v.sndDim ? .5 : 1}"><div role="radiogroup" aria-label="What Listen to Launch plays" style="position:relative;display:flex;margin:2px -10px 8px">
${v.modeChips.map((l) => html`<button class="opt" role="radio" aria-checked=${l.on} tabindex=${l.ti} onClick=${l.pick}><span class="rd" data-lit="1"><span class="pr spec"></span></span>${l.label}</button>`)}
<i class="bead" data-lit="1" style=${v.mdBead}></i>
</div></div>` : null}`)}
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
<div style="display:flex;align-items:center;gap:10px;border-bottom:1px solid rgba(36,48,44,.1)"><button class="swrow" role="switch" aria-checked=${v.repOn} onClick=${v.repFlip} onPointerEnter=${v.enter} onPointerLeave=${v.leave} onPointerDown=${v.down} onPointerUp=${v.up} onFocus=${v.enter} onBlur=${v.leave} style="display:flex;align-items:center;gap:12px;flex:1;min-height:60px;padding:0;border:0;background:none;font:inherit;color:var(--ink);text-align:left;cursor:pointer"><span style="flex:1;font-size:15px">Send crash reports<span style="display:block;font-size:12px;color:var(--ink2)">When something breaks: the error, the page, the last few controls used (by name), and the app version, browser, system and device type. Never your location, watch list, searches or anything you type. Sent on Wi-Fi where the browser can tell, posted publicly on Apogee's GitHub.</span></span><span class="swb"><canvas ref=${v.ref} width="216" height="160" aria-hidden="true"></canvas></span></button></div>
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

export const WINDOWS = {
  snd: { title: 'Sound', ic: 'ic-sound', body: sound },
  fb: { title: 'Send feedback', ic: 'ic-note', body: feedback },
  about: { title: 'About & sources', ic: 'ic-info', body: about },
};
