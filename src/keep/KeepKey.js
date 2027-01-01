// The key that keeps a thing, and lets it go again. The result shows on the key itself: raised says Keep, sunk says Kept, and if
// the device has no room it says that. The halls draw their own (explore/halls/scene.js) and use toggle() and wordFor() too.
import { Component } from 'preact';
import { html } from '../proto/html.js';
import { isKept, keep, unkeep, canKeep, onBook } from './store';
import { uiSound } from '../sound/engine';

/** what the key says when it couldn't be done */
export const wordFor = r => (r === 'full' ? 'No room left' : 'Can’t save here');
/** keep it or let it go; gives back how that went */
export function toggle(path, name, look) { const r = isKept(path) ? unkeep(path) : keep(path, name, look); uiSound(r === 'ok' ? (isKept(path) ? 'on' : 'off') : 'error'); return r; }

export class KeepKey extends Component {
  constructor(p) { super(p); this.state = { bad: '' }; this.press = () => { const r = toggle(this.props.path, this.props.name); clearTimeout(this.t); this.setState({ bad: r === 'ok' ? '' : wordFor(r) }); if (r !== 'ok') this.t = setTimeout(() => this.setState({ bad: '' }), 3500); }; }
  componentDidMount() { this.off = onBook(() => this.forceUpdate()); }
  componentWillUnmount() { this.off(); clearTimeout(this.t); }
  render({ path, name }, { bad }) {
    if (!canKeep(path)) return null; const on = isKept(path);
    return html`<button class="key lsec xkeep ${on ? 'sunk' : 'raised'}" data-lit="1" data-snd="none" aria-pressed=${on ? 'true' : 'false'} aria-label=${'Keep ' + name + ' in your wing'} onClick=${this.press}><svg width="18" height="18" aria-hidden="true"><use href="#ic-keep"></use></svg><span role="status">${bad || (on ? 'Kept' : 'Keep')}</span></button>`;
  }
}
