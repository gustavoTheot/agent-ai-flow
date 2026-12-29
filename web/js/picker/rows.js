/* The rows of the picker: a session with its character, which gains color once it is followed. */
import { sprite } from '../art/sprite.js';
import { h } from '../lib/dom.js';
import { ago } from '../lib/format.js';

/** @import { CatalogSession } from '../../../server/types.ts' */
/** @import { createSelection } from './selection.js' */
/** @import { Tree } from './groups.js' */

/**
 * What a row needs from the picker that shows it.
 * @typedef {object} Rows
 * @property {ReturnType<typeof createSelection>} selection
 * @property {Set<string>} parents ids of the sessions that have forks
 * @property {(change: () => void) => void} update applies a choice and redraws
 */

/**
 * @param {boolean} checked
 * @param {(checked: boolean) => void} onchange
 * @param {string} key finds the same box again after the list is redrawn
 * @param {string} [kind]
 */
export const checkbox = (checked, onchange, key, kind = 'tick') =>
  h('input', {
    type: 'checkbox',
    class: kind,
    checked,
    'data-focus': key,
    onchange: (e) => onchange(e.target.checked),
  });

/**
 * @param {Rows} rows
 * @param {CatalogSession} session
 * @param {number} depth how many forks away from the original
 * @param {boolean} named whether to say the project, where rows of several are mixed
 */
function sessionRow({ selection, parents, update }, session, depth, named) {
  const on = selection.isTracked(session);
  const row = h(
    'div',
    { class: `pick-row${on ? ' on' : ''}${depth ? ' fork' : ''}` },
    h(
      'label',
      { class: 'pick' },
      checkbox(on, (checked) => update(() => selection.set(session, checked)), `s:${session.id}`),
      h('span', { class: 'face' }, sprite(session.id, { head: true })),
      h(
        'span',
        { class: 'what' },
        h('span', { class: 'title', title: session.title }, session.title),
        named && h('span', { class: 'sub' }, session.projectName),
      ),
      session.agent && h('span', { class: 'agent' }, session.agent),
      session.running
        ? h('span', { class: 'when open' }, 'aberta')
        : h('span', { class: 'when' }, session.archived ? 'arquivada' : ago(session.lastActivityAt)),
    ),
    parents.has(session.id) &&
      h(
        'label',
        { class: 'forks' },
        checkbox(
          selection.followsForks(session.id),
          (checked) => update(() => selection.setForks(session.id, checked)),
          `f:${session.id}`,
        ),
        'incluir forks',
      ),
  );
  row.style.setProperty('--depth', String(depth));
  return row;
}

/**
 * @param {Rows} rows
 * @param {Tree[]} trees
 * @param {{ named?: boolean }} [options]
 */
export const treeRows = (rows, trees, { named = false } = {}) =>
  trees.flat().map(({ session, depth }) => sessionRow(rows, session, depth, named));
