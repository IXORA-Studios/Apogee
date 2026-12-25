// The loader as a piece of a page: <Loading word="Opening Explore" />
import { Component } from 'preact';
import { html } from '../proto/html.js';
import { waiting } from './Loader.js';
export class Loading extends Component {
  componentDidMount() { this.w = waiting(this.el, this.props.word || ''); } componentWillUnmount() { this.w.free(); }
  render() { return html`<div class="ix-page" ref=${e => { this.el = e; }}></div>`; }
}
