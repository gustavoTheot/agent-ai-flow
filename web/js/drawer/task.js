/* The drawer of a task: who is on it, where it is and closing it by hand. */
import { sprite } from '../art/sprite.js';
import { act, api } from '../lib/api.js';
import { h, link, patch } from '../lib/dom.js';
import { STATE_LABEL } from '../lib/format.js';
import { goTo } from '../lib/route.js';
import { taskName } from '../lib/work.js';
import { timeline } from '../ui/timeline.js';
import { closeButton, title } from './panel.js';
import { stagesFold, testsFold } from './proof.js';

/** @import { SessionView, TaskView } from '../../../server/types.ts' */
/** @import { OpenDrawer } from './drawer.js' */

/**
 * @param {TaskView} task
 * @param {boolean | null} done null goes back to automatic
 */
const mark = (task, done) =>
  act(() => api(`/api/tasks/${encodeURIComponent(task.id)}/done`, { method: 'POST', body: { done } }));

/** @param {SessionView} session */
const worker = (session) =>
  h(
    'button',
    { type: 'button', class: 'worker', 'data-key': session.id, onclick: () => goTo('s', session.id) },
    sprite(session.id, { state: session.state, head: true }),
    h('strong', null, session.title),
    h('span', { class: 'muted' }, STATE_LABEL[session.state].toLowerCase()),
  );

/** @param {TaskView} task */
const actions = (task) =>
  h(
    'div',
    { class: 'options' },
    task.column === 'done'
      ? h('button', { type: 'button', class: 'button quiet', onclick: () => mark(task, false) }, 'Reabrir tarefa')
      : h('button', { type: 'button', class: 'button quiet', onclick: () => mark(task, true) }, 'Marcar como done'),
    task.manualDone !== null &&
      h('button', { type: 'button', class: 'linkish muted', onclick: () => mark(task, null) }, 'Voltar ao automático'),
  );

/**
 * @param {OpenDrawer} drawer
 * @param {TaskView} task
 * @param {SessionView[]} sessions the ones that worked on it
 */
export function renderTask({ panel, head, top, bottom, close }, task, sessions) {
  patch(head, title(taskName(task), task.projectName), closeButton(close));
  top.className = 'now';
  patch(
    top,
    h(
      'div',
      { class: 'about' },
      h('p', null, task.title),
      task.work.prs.length > 0 &&
        h(
          'div',
          { class: 'links' },
          task.work.prs.map((pr) => link(pr.url, pr.label)),
        ),
    ),
    timeline(task.work),
    h('div', { class: 'about' }, sessions.map(worker), actions(task)),
  );
  patch(bottom, [
    testsFold(panel, task.work),
    stagesFold(panel, task.work, task.branch && h('p', { class: 'muted' }, `Branch ${task.branch}`)),
  ]);
}
