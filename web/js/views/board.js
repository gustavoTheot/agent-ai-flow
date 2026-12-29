/* The task board: one column per stage. */
import { sprite } from '../art/sprite.js';
import { h, link } from '../lib/dom.js';
import { ago, plural, STATE_LABEL } from '../lib/format.js';
import { DAY } from '../lib/now.js';
import { factTexts, shortPr, taskName } from '../lib/work.js';
import { testChips } from '../ui/chips.js';

/** @import { Column, SessionView, TaskView } from '../../../server/types.ts' */
/** @import { ViewContext } from './context.js' */

/** @type {[Column, string][]} */
const COLUMNS = [
  ['backlog', 'Task aberta'],
  ['planning', 'Plano'],
  ['investigation', 'Investigação'],
  ['development', 'Código'],
  ['testing', 'Testes'],
  ['delivery', 'PR'],
  ['done', 'Done'],
];
/** @type {[number, string][]} */
const PERIODS = [
  [1, 'últimas 24 horas'],
  [7, 'últimos 7 dias'],
  [30, 'últimos 30 dias'],
  [0, 'de sempre'],
];

/**
 * @param {TaskView} task
 * @param {Map<string, SessionView>} byId
 * @param {ViewContext} ctx
 */
function taskCard(task, byId, ctx) {
  const live = task.sessionIds.flatMap((id) => byId.get(id) ?? []).filter((s) => s.currentTaskId === task.id);
  const active = live.find((s) => s.state === 'needs_you') ?? live.find((s) => s.state === 'working');
  return h(
    'li',
    { class: `task ${active?.state ?? ''}`, 'data-key': task.id },
    h(
      'div',
      { class: 'task-top' },
      active && sprite(active.id, { state: active.state, head: true }),
      // The button is stretched over the card, so the whole card opens the task.
      h('button', { type: 'button', class: 'linkish name', onclick: () => ctx.openTask(task.id) }, taskName(task)),
      h('time', null, ago(task.work.lastAt)),
    ),
    active && h('span', { class: 'visually-hidden' }, STATE_LABEL[active.state]),
    h('p', { class: 'title' }, task.title),
    testChips(task.work.tests),
    factTexts(task.work).map((note) => h('p', { class: 'note' }, note)),
    h(
      'div',
      { class: 'foot' },
      h('span', null, task.projectName),
      h(
        'span',
        { class: 'links' },
        task.work.prs.map((pr) => link(pr.url, shortPr(pr.label))),
      ),
    ),
  );
}

/**
 * @param {TaskView[]} tasks
 * @param {SessionView[]} sessions
 * @param {ViewContext} ctx
 */
export function boardView(tasks, sessions, ctx) {
  const since = ctx.period ? Date.now() - ctx.period * DAY : 0;
  const visible = tasks.filter((t) => t.work.lastAt >= since);
  const byId = new Map(sessions.map((s) => [s.id, s]));

  return [
    h(
      'div',
      { class: 'now-head' },
      h('h1', null, `${plural(visible.length, 'tarefa', 'tarefas')} no período`),
      h(
        'label',
        null,
        'Atividade nos ',
        h(
          'select',
          { onchange: (e) => ctx.setPeriod(Number(/** @type {HTMLSelectElement} */ (e.target).value)) },
          PERIODS.map(([value, label]) => h('option', { value, selected: value === ctx.period }, label)),
        ),
      ),
    ),
    h(
      'div',
      { class: 'board' },
      COLUMNS.map(([id, label]) => {
        const list = visible.filter((t) => t.column === id);
        return h(
          'section',
          { class: `column col-${id}${list.length ? '' : ' vacant'}` },
          h('h2', null, label, list.length > 0 && h('b', null, list.length)),
          h(
            'ul',
            null,
            list.map((task) => taskCard(task, byId, ctx)),
          ),
        );
      }),
    ),
  ];
}
