/* Entry point: receives the live state, decides which view shows and keeps the person's preferences. */
import { sprite } from './art/sprite.js';
import { closeDetail, openDetail, remember, updateDetail } from './drawer/drawer.js';
import { act, api } from './lib/api.js';
import { byId, h, patch } from './lib/dom.js';
import { createNotifier, offerNotifications } from './lib/notify.js';
import { merge } from './lib/order.js';
import { goTo, parseHash } from './lib/route.js';
import { openSession } from './lib/sessions.js';
import { themeToggle } from './lib/theme.js';
import { createMini } from './mini/mini.js';
import { openPicker } from './picker/picker.js';
import { enableReorder, isDragging } from './reorder/reorder.js';
import { slide } from './reorder/slide.js';
import { boardView } from './views/board.js';
import { timelineView } from './views/history.js';
import { nowView } from './views/now.js';

/** @import { Snapshot } from '../../server/types.ts' */
/** @import { ViewContext } from './views/context.js' */

const view = byId('view');
const projectSelect = /** @type {HTMLSelectElement} */ (byId('project'));

/** @type {Snapshot | null} */
let state = null;
/** An answer to write in the drawer when it opens. @type {string | null} */
let draft = null;
let pickerOffered = false;
/** The order being saved. @type {{ order: string[], manual: boolean } | null} */
let pending = null;
let project = localStorage.getItem('torre:project') ?? '';
let period = Number(localStorage.getItem('torre:period') ?? 7);
const notifier = createNotifier((id) => goTo('s', id));
const miniButton = byId('mini');
const mini = createMini({
  openSession: (id) => goTo('s', id),
  onReorder: (ids) => arrange(ids),
  onSetManual: (manual) => context.setManual(manual),
  onToggle(open) {
    miniButton.setAttribute('aria-pressed', String(open));
    miniButton.textContent = open ? 'Fechar mini painel' : 'Mini painel';
  },
});

/** The mini panel follows the project filter and ordering, like the views. */
const feedMini = () =>
  state &&
  mini.update(
    state.sessions.filter((s) => !project || s.projectId === project),
    ordering(),
  );

/**
 * @param {string} id
 * @param {string} [text]
 */
function open(id, text) {
  draft = text ?? null;
  if (parseHash(location.hash).detail?.id === id) showDetail();
  else goTo('s', id);
}

/** The order being shown: the one still being saved wins over the one the server last sent. */
const ordering = () => pending ?? { order: state?.order ?? [], manual: state?.manual ?? false };

/**
 * Shows the new order at once and saves it, so it is the same in any browser and after a restart.
 * @param {string[]} order
 * @param {boolean} manual
 * @param {string} [message]
 */
async function save(order, manual, message) {
  const next = { order, manual };
  pending = next;
  feedMini();
  render();
  const saved = await act(() => api('/api/order', { method: 'PUT', body: next }), message);
  if (saved && state) Object.assign(state, next);
  if (pending === next) pending = null;
  feedMini();
  render();
}

const shownCards = () =>
  [.../** @type {NodeListOf<HTMLElement>} */ (view.querySelectorAll('.sortable > .card'))].map(
    (card) => /** @type {string} */ (card.dataset.key),
  );

/**
 * @param {string[]} shown
 * @param {string} [message]
 */
const arrange = (shown, message) => save(merge(ordering().order, shown), true, message);

/**
 * Keyboard version of dragging: one place back or forward.
 * @param {string} id
 * @param {number} step
 */
function nudge(id, step) {
  const card = view.querySelector(`.sortable > .card[data-key="${CSS.escape(id)}"]`);
  // Finished cards are a list apart: a card does not step from one list into the other.
  if (!(step < 0 ? card?.previousElementSibling : card?.nextElementSibling)) return;
  const shown = shownCards();
  const from = shown.indexOf(id);
  shown.splice(from, 1);
  shown.splice(from + step, 0, id);
  arrange(shown);
  // The card moved, so focus has to follow it.
  /** @type {HTMLElement | null} */ (view.querySelector(`.card[data-key="${CSS.escape(id)}"] .handle`))?.focus();
}

/** @type {ViewContext} */
const context = {
  open,
  openTask: (id) => goTo('t', id),
  openSession,
  get order() {
    return ordering().order;
  },
  get manual() {
    return ordering().manual;
  },
  // Turning "my order" on for the first time starts from what is on screen.
  setManual: (manual) => save(manual && !ordering().order.length ? shownCards() : ordering().order, manual),
  nudge,
  raise: (id) => arrange([id, ...shownCards().filter((other) => other !== id)], 'Voltou para a lista'),
  freshIds: notifier.fresh,
  openGroups: new Set(),
  get period() {
    return period;
  },
  setPeriod(value) {
    period = value;
    localStorage.setItem('torre:period', String(value));
    render();
  },
};

/** @param {string} current the view on screen */
function markCurrentView(current) {
  for (const a of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('[data-view]'))) {
    if (a.dataset.view === current) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}

/** @param {Snapshot} snapshot */
function renderProjectFilter(snapshot) {
  const projects = new Map(snapshot.sessions.map((s) => [s.projectId, s.projectName]));
  if (project && !projects.has(project)) project = '';
  // Redrawing an open select would close it.
  if (document.activeElement === projectSelect) return;
  patch(
    projectSelect,
    h('option', { value: '' }, 'Todos os projetos'),
    [...projects].sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => h('option', { value: id }, name)),
  );
  projectSelect.value = project;
}

function emptyView(/** @type {Snapshot} */ { loading }) {
  if (loading.total) return [h('h1', null, `Lendo o histórico: ${loading.done} de ${loading.total} sessões`)];
  return [
    h(
      'div',
      { class: 'empty' },
      h('h1', null, 'Escolha o que acompanhar'),
      h(
        'p',
        null,
        'Marque projetos inteiros, sessões soltas ou uma sessão com todos os forks. A Torre só lê o histórico do que você marcar.',
      ),
      h('button', { type: 'button', class: 'button', onclick: openPicker }, 'Escolher sessões'),
    ),
  ];
}

/**
 * @param {Snapshot} snapshot
 * @param {string} name which view
 */
function content(snapshot, name) {
  if (!snapshot.sessions.length) return emptyView(snapshot);
  const sessions = snapshot.sessions.filter((s) => !project || s.projectId === project);
  if (name === 'tarefas') {
    const tasks = snapshot.tasks.filter((t) => !project || t.projectIds.includes(project));
    return boardView(tasks, sessions, context);
  }
  if (name === 'historico') return timelineView(snapshot.timeline, sessions, context);
  return nowView(sessions, context);
}

function render() {
  // A live update must not move the cards under the pointer; the drop redraws.
  if (!state || isDragging()) return;
  const { view: name } = parseHash(location.hash);
  markCurrentView(name);
  renderProjectFilter(state);
  const next = content(state, name);
  // Cards that change place slide there.
  slide(view, () => patch(view, next));
}

function showDetail() {
  if (!state) return;
  const { detail } = parseHash(location.hash);
  if (!detail) {
    closeDetail();
    return;
  }
  openDetail({ ...detail, draft }, state, () => {
    draft = null;
    const route = parseHash(location.hash);
    if (route.detail) history.replaceState(null, '', `#${route.view}`);
  });
  draft = null;
}

/** @param {Snapshot} snapshot */
function receive(snapshot) {
  state = snapshot;
  remember(snapshot);
  notifier.announce(snapshot.sessions, snapshot.loading.total > 0);
  feedMini();
  render();
  const { detail } = parseHash(location.hash);
  if (detail && !(/** @type {HTMLDialogElement} */ (byId('drawer')).open)) showDetail();
  else updateDetail(snapshot);
  if (!snapshot.configured && !pickerOffered) {
    pickerOffered = true;
    openPicker();
  }
}

function connect() {
  const connection = byId('connection');
  const events = new EventSource('/api/events');
  events.onopen = () => {
    connection.textContent = '';
  };
  events.onerror = () => {
    connection.textContent = 'Sem conexão com o servidor. Tentando de novo.';
  };
  events.onmessage = (message) => receive(JSON.parse(message.data));
}

window.addEventListener('hashchange', () => {
  render();
  showDetail();
});
projectSelect.addEventListener('change', () => {
  project = projectSelect.value;
  localStorage.setItem('torre:project', project);
  feedMini();
  render();
});
miniButton.addEventListener('pointerenter', () => mini.prepare());
miniButton.addEventListener('focus', () => mini.prepare());
miniButton.addEventListener('click', () => mini.toggle());
byId('choose').addEventListener('click', openPicker);
themeToggle(byId('theme'));
enableReorder(view, { onOrder: () => arrange(shownCards()), done: render });
/** @type {HTMLElement} */ (document.querySelector('.brand')).prepend(sprite('torre', { state: 'plain', head: true }));
offerNotifications(byId('notify'));
setInterval(() => !document.querySelector('dialog[open]') && render(), 30_000);
connect();
