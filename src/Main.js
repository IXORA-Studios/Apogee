import { Logic } from './proto/logic.js';
import template from './proto/template.js';
import { cues } from './sound/cues.js';
import { readWatch } from './sky/launches';

// The prototype's component, rendered with Preact: renderVals() hands the template its values.
// After each render, what changed on screen is handed to the sound cues.
export class Main extends Logic {
  render() {
    const v = this.renderVals();
    this.sndNow = { sheetOpen: v.sheetOpen, moreOpen: v.moreOpen, sndOpen: v.sndOpen, helpOpen: v.helpOpen, ambientOn: v.ambientOn, ld: v.ld, sndHero: v.sndHero, osel: this.state.osel, tab: this.state.tab, watchN: Object.keys(readWatch()).length };
    return template(v);
  }
  componentDidUpdate(pp, ps) {
    super.componentDidUpdate(pp, ps);
    cues(this.sndPrev, this.sndNow); this.sndPrev = this.sndNow;
  }
  componentDidMount() { super.componentDidMount(); this.sndPrev = this.sndNow; }
}
