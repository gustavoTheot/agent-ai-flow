/* The card of one session in the "Agora" view. */
import { sprite } from '../art/sprite.js';
import { h } from '../lib/dom.js';
import { ATTENTION_LABEL, ago } from '../lib/format.js';
import { currentStage, currentStep, jiraNote } from '../lib/work.js';
import { testChips } from './chips.js';
import { reachButton } from './reach.js';
import { timeline } from './timeline.js';

/** @import { SessionState, SessionView } from '../../../server/types.ts' */

/**
 * @typedef {object} CardContext
 * @property {(id: string, draft?: string) => void} open opens the drawer, with an answer already written
 * @property {(id: string) => unknown} openSession opens the session in its agent
 * @property {(id: string, step: number) => void} nudge moves the card one place
 * @property {(id: string) => void} raise brings a folded session back to the list
 * @property {boolean} sortable
 * @property {boolean} fresh it has just started calling
 */

/** @type {Record<SessionState, string>} */
const STATE_SHORT = {
  needs_you: 'Precisa de você',
  error: 'Com erro',
  working: 'Trabalhando',
  unseen: 'Terminou',
  idle: 'Parada',
};
const DEFAULT_BRANCHES = ['main', 'master', 'develop', 'developer'];
const ARROWS = new Map([
  ['ArrowUp', -1],
  ['ArrowLeft', -1],
  ['ArrowDown', 1],
  ['ArrowRight', 1],
]);

/**
 * What the character is saying: what it needs, what it is doing or how it ended.
 * @param {SessionView} session
 * @param {CardContext['open']} open
 */
function speech(session, open) {
  const { attention } = session;
  if (attention) {
    return [
      h('p', { class: 'clamp' }, h('b', null, ATTENTION_LABEL[attention.kind]), ' ', attention.text),
      attention.options.length > 0 &&
        h(
          'div',
          { class: 'options' },
          attention.options.map((option) =>
            h(
              'button',
              { type: 'button', class: 'button quiet small', onclick: () => open(session.id, option) },
              option,
            ),
          ),
        ),
    ];
  }
  if (session.state === 'working') {
    const step = currentStep(session.checklist);
    return [
      h('p', { class: 'clamp' }, h('b', null, 'Agora:'), ' ', session.activity ?? 'pensando'),
      step && h('p', { class: 'clamp' }, step),
    ];
  }
  const summary = session.recap ?? session.lastReply;
  return [h('p', { class: summary ? 'clamp' : 'muted' }, summary ?? 'Sem atividade própria ainda')];
}

/**
 * The button that drags the card, or moves it with the arrows.
 * @param {SessionView} session
 * @param {CardContext['nudge']} nudge
 */
const handle = (session, nudge) =>
  h('button', {
    type: 'button',
    class: 'handle',
    title: 'Arraste para mudar a ordem',
    'aria-label': `Mover ${session.title}. Use as setas para mudar a posição.`,
    onkeydown: (event) => {
      const step = ARROWS.get(event.key);
      if (!step) return;
      event.preventDefault();
      nudge(session.id, step);
    },
  });

/**
 * @param {SessionView} session
 * @param {CardContext} context
 */
function header(session, { open, nudge, sortable }) {
  const branch = session.branch && !DEFAULT_BRANCHES.includes(session.branch) ? session.branch : null;
  return h(
    'header',
    { class: 'card-head' },
    sortable && handle(session, nudge),
    h(
      'div',
      { class: 'who' },
      h('button', { type: 'button', class: 'linkish name', onclick: () => open(session.id) }, session.title),
      h(
        'div',
        { class: 'meta' },
        h('span', null, session.projectName),
        session.agent.id !== 'claude' && h('span', { class: 'agent' }, session.agent.name),
        branch && h('span', { class: 'branch', title: branch }, branch),
      ),
    ),
    h(
      'div',
      { class: 'status' },
      h('span', { class: 'pill' }, STATE_SHORT[session.state]),
      h('time', null, ago(session.lastActivityAt)),
    ),
  );
}

/**
 * @param {SessionView} session
 * @param {CardContext} context
 */
function footer(session, { open, openSession, sortable, raise }) {
  const key = /^[A-Z][A-Z0-9]*-\d+$/.test(session.currentTaskId ?? '') ? session.currentTaskId : null;
  const note = jiraNote(session.work);
  return h(
    'footer',
    { class: 'card-foot' },
    h(
      'div',
      { class: 'signals' },
      key && h('b', { class: 'key' }, key),
      session.work.jiraStatus &&
        h('span', { class: 'chip', title: 'Último status visto no Jira' }, session.work.jiraStatus),
      testChips(session.work.tests),
      note && h('span', { class: 'muted' }, note),
    ),
    h(
      'div',
      { class: 'actions' },
      !sortable &&
        h('button', { type: 'button', class: 'button quiet', onclick: () => raise(session.id) }, 'Trazer para cima'),
      h('button', { type: 'button', class: 'button quiet', onclick: () => open(session.id) }, 'Detalhes'),
      reachButton(session, openSession),
    ),
  );
}

/**
 * @param {SessionView} session
 * @param {CardContext} context
 */
export function card(session, context) {
  const stage = currentStage(session.work);
  return h(
    'article',
    { class: `card ${session.state}${context.fresh ? ' fresh' : ''}`, 'data-key': session.id },
    header(session, context),
    timeline(session.work, sprite(session.id, { state: session.state, stage })),
    h('div', { class: `speech at-${stage ?? 'planning'}` }, speech(session, context.open)),
    session.lastPrompt && h('p', { class: 'asked clamp' }, `Você pediu: ${session.lastPrompt}`),
    footer(session, context),
  );
}
