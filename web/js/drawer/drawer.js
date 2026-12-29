/* The side panel for one session or one task: opening, closing and keeping it up to date. The compose box
   survives live updates. */
import { act, api } from '../lib/api.js';
import { byId, h, patch } from '../lib/dom.js';
import { sessionUrl } from '../lib/sessions.js';
import { composeBox } from './compose.js';
import { closeButton, createPanel, title } from './panel.js';
import { renderSession } from './session.js';
import { renderTask } from './task.js';

/** @import { Snapshot, TimelineItem } from '../../../server/types.ts' */
/** @import { Panel } from './panel.js' */

/**
 * The drawer while it is open.
 * @typedef {object} OpenDrawer
 * @property {string} kind 'session' or 'task'
 * @property {string} id
 * @property {HTMLElement} head
 * @property {HTMLElement} top
 * @property {HTMLElement | null} compose only a session has one
 * @property {HTMLElement} bottom
 * @property {Panel} panel
 * @property {TimelineItem[] | null} history
 * @property {number} historyAt the activity time the history was loaded for
 * @property {() => void} close
 * @property {(text: string) => void} fill writes an answer in the compose box
 */

const dialog = /** @type {HTMLDialogElement} */ (byId('drawer'));
/** @type {OpenDrawer | null} */
let current = null;
/** @type {Pick<Snapshot, 'sessions' | 'tasks' | 'runs'>} */
let latest = { sessions: [], tasks: [], runs: [] };

/** @param {Snapshot} state */
export const remember = (state) => {
  latest = state;
};

/** @param {string} text */
function fill(text) {
  const input = current?.compose?.querySelector('textarea');
  if (!input) return;
  input.value = text;
  input.focus();
}

/**
 * @param {string} kind
 * @param {string} id
 * @param {string | null | undefined} draft
 * @returns {OpenDrawer}
 */
function build(kind, id, draft) {
  return {
    kind,
    id,
    head: h('header', { class: 'drawer-head' }),
    top: h('div'),
    compose: kind === 'session' ? composeBox(id, draft, () => latest.sessions.find((s) => s.id === id)) : null,
    bottom: h('div'),
    // A panel left behind by a drawer that was closed redraws nothing.
    panel: createPanel((panel) => current?.panel === panel && updateDetail(latest)),
    history: null,
    historyAt: 0,
    close: () => dialog.close(),
    fill,
  };
}

/**
 * @param {{ kind: string, id: string, draft?: string | null }} target
 * @param {Snapshot} state
 * @param {() => void} onClose
 */
export function openDetail({ kind, id, draft }, state, onClose) {
  if (current?.kind === kind && current.id === id && dialog.open) {
    if (draft) fill(draft);
    return;
  }
  current = build(kind, id, draft);
  const { head, top, compose, bottom } = current;
  dialog.replaceChildren(head, top, ...(compose ? [compose] : []), bottom);
  dialog.onclose = () => {
    current = null;
    onClose();
  };
  // A click on the backdrop lands on the dialog element itself.
  // A handler that returns false cancels the click, which would stop every unfold inside the panel.
  dialog.onclick = (event) => {
    if (event.target === dialog) dialog.close();
  };
  updateDetail(state);
  if (!dialog.open) dialog.showModal();
  // Opening the panel must not land in the text field, unless it arrives with an answer already written.
  const first = draft && compose ? compose.querySelector('textarea') : head.querySelector('.close');
  /** @type {HTMLElement | null} */ (first)?.focus();
}

export function closeDetail() {
  if (dialog.open) dialog.close();
}

/**
 * @param {OpenDrawer} view
 * @param {string} message
 */
function renderMissing({ head, top, bottom, close }, message) {
  patch(head, title(message, ''), closeButton(close));
  patch(top);
  patch(bottom);
}

/** @param {Pick<Snapshot, 'sessions' | 'tasks' | 'runs'>} state */
export function updateDetail(state) {
  const view = current;
  if (!view) return;
  if (view.kind === 'task') {
    const task = state.tasks.find((t) => t.id === view.id);
    if (!task) return renderMissing(view, 'Tarefa não encontrada');
    const workers = state.sessions.filter((s) => task.sessionIds.includes(s.id));
    return renderTask(view, task, workers);
  }
  const session = state.sessions.find((s) => s.id === view.id);
  if (view.compose) view.compose.hidden = !session;
  if (!session) return renderMissing(view, 'Sessão fora do acompanhamento');
  renderSession(view, session, /** @type {Snapshot} */ (state));
  if (session.lastActivityAt !== view.historyAt) loadHistory(view, session.lastActivityAt);
}

/**
 * @param {OpenDrawer} view
 * @param {number} activityAt
 */
async function loadHistory(view, activityAt) {
  view.historyAt = activityAt;
  const data = await act(() => api(`${sessionUrl(view.id)}/history`));
  if (!data || current !== view) return;
  view.history = data.items;
  updateDetail(latest);
}
