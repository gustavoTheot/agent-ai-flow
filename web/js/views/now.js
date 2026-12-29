/* The "Agora" view: where every session is and who is waiting for you. */
import { h } from '../lib/dom.js';
import { arrangeNow } from '../lib/now.js';
import { card } from '../ui/card.js';
import { overview } from '../ui/map.js';

/** @import { SessionView } from '../../../server/types.ts' */
/** @import { ViewContext } from './context.js' */

/**
 * @param {SessionView[]} sessions
 * @param {ViewContext} ctx
 */
export function nowView(sessions, ctx) {
  const { headline, main, running, closed, old, dormant } = arrangeNow(sessions, ctx, Date.now());

  const cards = (/** @type {SessionView[]} */ list, /** @type {boolean} */ sortable) =>
    list.map((s) => card(s, { ...ctx, sortable, fresh: ctx.freshIds.has(s.id) }));
  const mode = (/** @type {boolean} */ manual, /** @type {string} */ label) =>
    h(
      'button',
      { type: 'button', 'aria-pressed': String(ctx.manual === manual), onclick: () => ctx.setManual(manual) },
      label,
    );
  const folded = (/** @type {string} */ key, /** @type {string} */ title, /** @type {SessionView[]} */ list) =>
    list.length > 0 &&
    h(
      'details',
      {
        class: 'group',
        'data-key': key,
        open: ctx.openGroups.has(key),
        ontoggle: (e) => (e.target.open ? ctx.openGroups.add(key) : ctx.openGroups.delete(key)),
      },
      h('summary', null, h('h2', null, `${title} (${list.length})`)),
      h('div', { class: 'cards' }, cards(list, false)),
    );

  return [
    h(
      'div',
      { class: 'now-head', 'data-key': 'head' },
      h('h1', null, `${headline}.`),
      h(
        'div',
        { class: 'order-mode', role: 'group', 'aria-label': 'Ordem dos cartões' },
        mode(false, 'Por urgência'),
        mode(true, 'Minha ordem'),
      ),
    ),
    overview(main, ctx.open),
    h('div', { class: 'cards sortable', 'data-key': 'cards' }, cards(running, true)),
    closed.length > 0 &&
      h('h2', { class: 'finished-head', 'data-key': 'finished-head' }, `Concluídas (${closed.length})`),
    closed.length > 0 && h('div', { class: 'cards sortable', 'data-key': 'finished' }, cards(closed, true)),
    folded('old', 'Pendências com mais de 3 dias', old),
    folded('dormant', 'Sem atividade há mais de 7 dias', dormant),
  ];
}
