import { Logic } from './proto/logic.js';
import template from './proto/template.js';

// The prototype's component, rendered with Preact: renderVals() hands the template its values.
export class Main extends Logic {
  render() { return template(this.renderVals()); }
}
