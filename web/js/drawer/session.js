/* The drawer of a session: what matters now, and one line per subject below it. */
import { sprite } from '../art/sprite.js';
import { act, api } from '../lib/api.js';
import { h, link, patch } from '../lib/dom.js';
import { ATTENTION_LABEL, STATE_LABEL, stamp } from '../lib/format.js';
import { goTo } from '../lib/route.js';
import { copy, openSession, sessionUrl } from '../lib/sessions.js';
import { currentStage, currentStep, taskName } from '../lib/work.js';
import { reachButton } from '../ui/reach.js';
import { timeline } from '../ui/timeline.js';
import { closeButton, title } from './panel.js';
import { stagesFold, testsFold } from './proof.js';

/** @import { Run, SessionView, Snapshot, TaskView, TimelineItem } from '../../../server/types.ts' */
/** @import { Child } from '../lib/dom.js' */
/** @import { OpenDrawer } from './drawer.js' */
/** @import { Panel } from './panel.js' */

const RECENT_EVENTS = 15;
const TASK_CHIPS = 30;
/** @type {Record<Run['status'], string>} */
const RUN_LABEL = { running: 'Rodando', done: 'Concluído', failed: 'Falhou', cancelled: 'Cancelado' };

/** @param {SessionView} session */
const dismiss = (session) =>
  act(() => api(`${sessionUrl(session.id)}/dismiss`, { method: 'POST' }), 'Aviso dispensado');

/**
 * The one thing to read first: what it asks, what it is doing, or how it left things.
 * @param {OpenDrawer} drawer
 * @param {SessionView} session
 */
function highlight({ panel, fill }, session) {
  const box = (/** @type {string | null} */ label, /** @type {Child[]} */ ...content) =>
    h('div', { class: 'highlight' }, label && h('h3', null, label), content);
  const { attention } = session;
  if (attention) {
    return box(
      ATTENTION_LABEL[attention.kind],
      panel.longText(attention.text),
      h(
        'div',
        { class: 'options' },
        attention.options.map((option) =>
          h('button', { type: 'button', class: 'button quiet small', onclick: () => fill(option) }, option),
        ),
        h(
          'button',
          { type: 'button', class: 'linkish muted dismiss', onclick: () => dismiss(session) },
          'Já vi, tirar da fila',
        ),
      ),
    );
  }
  if (session.state === 'working') {
    const step = currentStep(session.checklist);
    return box('Fazendo agora', h('p', null, session.activity ?? 'pensando'), step && h('p', { class: 'muted' }, step));
  }
  const summary = session.recap ?? session.lastReply;
  return summary
    ? box('Última resposta', panel.longText(summary))
    : box(null, h('p', { class: 'muted' }, 'Sem atividade própria ainda'));
}

/** @param {Run} run */
const runBlock = (run) =>
  h(
    'div',
    { class: 'run' },
    h('p', null, h('strong', null, `${RUN_LABEL[run.status]}${run.fork ? ' (em um fork)' : ''}: `), run.prompt),
    run.status === 'running' &&
      h(
        'button',
        {
          type: 'button',
          class: 'button quiet small',
          onclick: () => act(() => api(`/api/runs/${run.id}/cancel`, { method: 'POST' })),
        },
        'Cancelar envio',
      ),
    run.output && h('pre', null, run.output),
  );

/**
 * @param {Panel} panel
 * @param {Run[]} runs
 */
function runsRow(panel, runs) {
  if (!runs.length) return null;
  const gist = runs.some((r) => r.status === 'running') ? 'rodando' : `${runs.length}`;
  return panel.fold('runs', 'Envios em segundo plano', gist, () => runs.map(runBlock));
}

/**
 * @param {Panel} panel
 * @param {SessionView} session
 */
function talkRow(panel, session) {
  const asked = session.lastPrompt;
  const reply = session.recap ?? session.lastReply;
  if (!asked && !reply) return null;
  return panel.fold('talk', 'Conversa', asked ?? '', () => [
    asked && h('p', null, h('strong', null, 'Você pediu: '), asked),
    reply && h('p', null, h('strong', null, 'Resposta: '), reply),
  ]);
}

/**
 * @param {Panel} panel
 * @param {SessionView['checklist']} checklist
 */
function checklistRow(panel, checklist) {
  if (!checklist.length) return null;
  const done = checklist.filter((i) => i.status === 'completed').length;
  return panel.fold('checklist', 'Checklist', `${done} de ${checklist.length}`, () =>
    h(
      'ul',
      { class: 'checklist' },
      checklist.map((i) => h('li', { class: i.status }, i.content)),
    ),
  );
}

/**
 * @param {Panel} panel
 * @param {SessionView} session
 * @param {TaskView[]} tasks
 */
function tasksRow(panel, session, tasks) {
  const related = tasks.filter((t) => session.taskIds.includes(t.id));
  if (!related.length) return null;
  const prs = [...new Map(related.flatMap((t) => t.work.prs).map((p) => [p.url, p])).values()];
  const active = related.find((t) => t.id === session.currentTaskId);
  const gist = [
    active && taskName(active),
    related.length > 1 && `mais ${related.length - 1}`,
    prs.length > 0 && `${prs.length} PR`,
  ].filter(Boolean);
  return panel.fold('tasks', 'Tasks e PRs', gist.join(', '), () => [
    prs.length > 0 &&
      h(
        'div',
        { class: 'links' },
        prs.map((p) => link(p.url, p.label)),
      ),
    h(
      'div',
      { class: 'chips' },
      related
        .slice(0, TASK_CHIPS)
        .map((t) =>
          h(
            'button',
            { type: 'button', class: 'button quiet small', title: t.title, onclick: () => goTo('t', t.id) },
            taskName(t),
          ),
        ),
    ),
  ]);
}

/**
 * @param {Panel} panel
 * @param {TimelineItem[] | null} history null while it loads
 */
function historyRow(panel, history) {
  const gist = history ? `${history.length} eventos` : 'carregando';
  return panel.fold('history', 'Histórico', gist, () => {
    if (!history) return h('p', { class: 'muted' }, 'Carregando');
    const all = panel.isOpen('whole-history');
    return [
      h(
        'ol',
        { class: 'log' },
        history
          .slice(0, all ? history.length : RECENT_EVENTS)
          .map((i) =>
            h(
              'li',
              { class: `t-${i.type} ${i.result ?? ''}` },
              h('time', null, stamp(i.at)),
              h('span', { class: 'text' }, i.url ? link(i.url, i.text) : i.text),
            ),
          ),
      ),
      !all &&
        history.length > RECENT_EVENTS &&
        h(
          'button',
          { type: 'button', class: 'linkish read', onclick: () => panel.setOpen('whole-history', true) },
          'Ver os mais antigos',
        ),
    ];
  });
}

/**
 * @param {Panel} panel
 * @param {SessionView} session
 */
function sessionRow(panel, session) {
  const { agent, resume } = session;
  return panel.fold('session', 'Sessão', session.branch ?? '', () => [
    agent.id !== 'claude' && h('p', null, h('strong', null, 'Agente: '), agent.name),
    session.branch && h('p', null, h('strong', null, 'Branch: '), session.branch),
    session.model && h('p', null, h('strong', null, 'Modelo: '), session.model),
    resume &&
      h(
        'button',
        { type: 'button', class: 'button quiet small', onclick: () => copy(resume, 'Comando copiado') },
        'Copiar comando de terminal',
      ),
  ]);
}

/**
 * @param {OpenDrawer} drawer
 * @param {SessionView} session
 * @param {Snapshot} state
 */
export function renderSession(drawer, session, state) {
  const { panel, head, top, bottom } = drawer;
  head.className = `drawer-head ${session.state}`;
  patch(
    head,
    sprite(session.id, { state: session.state, stage: currentStage(session.work) }),
    title(session.title, `${session.projectName}, ${STATE_LABEL[session.state].toLowerCase()}`),
    reachButton(session, openSession),
    closeButton(drawer.close),
  );

  top.className = `now ${session.state}`;
  patch(top, highlight(drawer, session), timeline(session.work));

  patch(bottom, [
    runsRow(
      panel,
      state.runs.filter((r) => r.sessionId === session.id),
    ),
    talkRow(panel, session),
    testsFold(panel, session.work),
    checklistRow(panel, session.checklist),
    tasksRow(panel, session, state.tasks),
    stagesFold(panel, session.work),
    historyRow(panel, drawer.history),
    sessionRow(panel, session),
  ]);
}
