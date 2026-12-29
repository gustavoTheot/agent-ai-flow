/* The pieces every drawer is made of: its header and the rows that unfold. */
import { icon } from '../art/icons.js';
import { h } from '../lib/dom.js';

/** @import { Child } from '../lib/dom.js' */

/** Longer texts start cut, with a way to read them whole. */
const LONG_TEXT = 220;

/**
 * @typedef {object} Panel
 * @property {(key: string) => boolean} isOpen
 * @property {(key: string, open: boolean) => void} setOpen
 * @property {(key: string, label: string, gist: string, content: () => Child, tone?: string | null) => HTMLElement} fold
 * @property {(text: string) => Child} longText
 */

/**
 * Remembers what the person unfolded, so a live update does not fold it back.
 * @param {(panel: Panel) => void} redraw
 * @returns {Panel}
 */
export function createPanel(redraw) {
  const opened = new Set();

  /** @type {Panel} */
  const panel = {
    isOpen: (key) => opened.has(key),
    setOpen(key, open) {
      if (opened.has(key) === open) return;
      if (open) opened.add(key);
      else opened.delete(key);
      redraw(panel);
    },
    /** One line of the drawer: a label, the gist, and the rest when asked. `content` is only built when open. */
    fold(key, label, gist, content, tone) {
      const open = opened.has(key);
      return h(
        'details',
        // The toggle event also fires for elements that are only being compared, which are not connected.
        {
          class: 'fold',
          'data-key': key,
          open,
          ontoggle: (e) => e.target.isConnected && panel.setOpen(key, e.target.open),
        },
        h(
          'summary',
          null,
          h('span', { class: 'fold-label' }, label),
          h('span', { class: `fold-gist ${tone ?? ''}` }, gist),
        ),
        open && h('div', { class: 'fold-body' }, content()),
      );
    },
    longText(text) {
      const long = text.length > LONG_TEXT;
      const whole = opened.has('text');
      return [
        h('p', { class: long && !whole ? 'clamp' : null }, text),
        long &&
          h(
            'button',
            { type: 'button', class: 'linkish read', onclick: () => panel.setOpen('text', !whole) },
            whole ? 'Mostrar menos' : 'Ler tudo',
          ),
      ];
    },
  };
  return panel;
}

/**
 * @param {string} text
 * @param {string} sub
 */
export const title = (text, sub) => h('div', null, h('h2', null, text), h('div', { class: 'muted' }, sub));

/** @param {() => void} close */
export const closeButton = (close) =>
  h('button', { type: 'button', class: 'button quiet close', 'aria-label': 'Fechar', onclick: close }, icon('close'));
