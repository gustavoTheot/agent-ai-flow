/*
 * Choosing what to follow: projects on the left, their sessions on the right, and at the bottom the characters
 * that will be on the board.
 */
import { sprite } from '../art/sprite.js';
import { act, api } from '../lib/api.js';
import { byId, h, patch } from '../lib/dom.js';
import { plural } from '../lib/format.js';
import { forest, projectsOf, splitByAge } from './groups.js';
import { checkbox, treeRows } from './rows.js';
import { createSelection } from './selection.js';

/** @import { CatalogSession, CatalogView } from '../../../server/types.ts' */
/** @import { Project } from './groups.js' */
/** @import { Rows } from './rows.js' */

/**
 * The picker while it is open.
 * @typedef {object} Picker
 * @property {CatalogSession[]} sessions
 * @property {ReturnType<typeof createSelection>} selection
 * @property {string} query
 * @property {boolean} archived whether archived sessions are listed
 * @property {string | null} view the project on the right, or null for the sessions open right now
 * @property {Set<string>} unfolded projects whose old sessions are in sight
 * @property {HTMLElement} rail
 * @property {HTMLElement} pane
 * @property {HTMLElement} heads
 * @property {HTMLElement} count
 */

const dialog = /** @type {HTMLDialogElement} */ (byId('picker'));
/** How many characters the bottom line shows before it only counts the rest. */
const HEADS = 9;

/** @param {Picker} picker */
const listed = ({ sessions, selection, archived }) =>
  sessions.filter((s) => archived || !s.archived || selection.isTracked(s));

/**
 * @param {Picker} picker
 * @returns {Rows}
 */
const rowsOf = (picker) => ({
  selection: picker.selection,
  parents: new Set(picker.sessions.flatMap((s) => s.forkedFrom ?? [])),
  update(change) {
    change();
    render(picker);
  },
});

/**
 * @param {Picker} picker
 * @param {string | null} view
 */
function show(picker, view) {
  picker.view = view;
  picker.query = '';
  const search = /** @type {HTMLInputElement | null} */ (dialog.querySelector('input[type="search"]'));
  if (search) search.value = '';
  render(picker);
  picker.pane.scrollTop = 0;
}

/**
 * @param {Picker} picker
 * @param {{ id: string | null, name: string, note: string, live: boolean, label: string }} item
 */
function railItem(picker, { id, name, note, live, label }) {
  const current = !picker.query && picker.view === id;
  return h(
    'button',
    {
      type: 'button',
      class: 'rail-item',
      'aria-current': current ? 'true' : undefined,
      'data-focus': `r:${id}`,
      onclick: () => show(picker, id),
    },
    h('span', { class: 'name', title: name }, name),
    live && h('span', { class: 'live', title: 'Tem conversa aberta agora' }),
    h('span', { class: 'tally', title: label }, note),
  );
}

/**
 * @param {Picker} picker
 * @param {Project[]} projects
 */
function rail(picker, projects) {
  const { selection, sessions } = picker;
  const open = sessions.filter((s) => s.running).length;
  const items = projects.map((project) => {
    const chosen = project.sessions.filter(selection.isTracked).length;
    return railItem(picker, {
      id: project.id,
      name: project.name,
      note: chosen ? `${chosen} de ${project.sessions.length}` : String(project.sessions.length),
      live: project.sessions.some((s) => s.running),
      label: plural(chosen, 'escolhida', 'escolhidas'),
    });
  });
  return [
    railItem(picker, { id: null, name: 'Abertas agora', note: String(open), live: open > 0, label: 'abertas' }),
    h('p', { class: 'rail-title' }, 'Projetos'),
    ...items,
    sessions.some((s) => s.archived) &&
      h(
        'label',
        { class: 'archived' },
        checkbox(
          picker.archived,
          (checked) => {
            picker.archived = checked;
            render(picker);
          },
          'archived',
        ),
        'Mostrar arquivadas',
      ),
  ];
}

/** @param {Picker} picker */
function openNow(picker) {
  const running = listed(picker).filter((s) => s.running);
  const markAll = () => {
    for (const s of running) picker.selection.set(s, true);
    render(picker);
  };
  return [
    h(
      'div',
      { class: 'pane-head' },
      h('h3', null, 'Abertas agora'),
      running.length > 0 &&
        h(
          'button',
          { type: 'button', class: 'button quiet small', 'data-focus': 'all', onclick: markAll },
          'Marcar todas',
        ),
    ),
    running.length
      ? treeRows(rowsOf(picker), forest(running), { named: true })
      : h('p', { class: 'empty' }, 'Nenhuma conversa aberta agora. Escolha um projeto ao lado.'),
  ];
}

/**
 * @param {Picker} picker
 * @param {Project} project
 */
function oneProject(picker, project) {
  const { selection, unfolded } = picker;
  const { current, old } = splitByAge(forest(project.sessions), Date.now());
  const folded = old.flat().length;
  const whole = (/** @type {boolean} */ on) => {
    selection.setProject(project.sessions, project.id, on);
    render(picker);
  };
  return [
    h('div', { class: 'pane-head' }, h('h3', null, project.name)),
    h(
      'label',
      { class: 'whole' },
      h(
        'span',
        null,
        h('b', null, 'Acompanhar o projeto inteiro'),
        h('span', { class: 'sub' }, 'As conversas novas deste projeto entram sozinhas.'),
      ),
      checkbox(selection.hasProject(project.id), whole, `p:${project.id}`, 'switch'),
    ),
    treeRows(rowsOf(picker), current),
    folded > 0 &&
      h(
        'details',
        {
          class: 'older',
          open: unfolded.has(project.id),
          ontoggle: (e) => {
            if (/** @type {HTMLDetailsElement} */ (e.target).open) unfolded.add(project.id);
            else unfolded.delete(project.id);
          },
        },
        h('summary', { 'data-focus': 'older' }, `Sem uso há mais de 30 dias (${folded})`),
        treeRows(rowsOf(picker), old),
      ),
  ];
}

/**
 * What was searched for, across every project.
 * @param {Picker} picker
 */
function found(picker) {
  const matches = listed(picker).filter((s) => `${s.title} ${s.projectName}`.toLowerCase().includes(picker.query));
  if (!matches.length) return h('p', { class: 'empty' }, 'Nada com esse nome. Tente o nome do projeto.');
  return projectsOf(matches).map((project) => [
    h('div', { class: 'pane-head' }, h('h3', null, project.name)),
    treeRows(rowsOf(picker), forest(project.sessions)),
  ]);
}

/** @param {Picker} picker */
function roster(picker) {
  const chosen = picker.sessions.filter(picker.selection.isTracked);
  const rest = chosen.length - HEADS;
  // Keyed, so only a character that has just arrived hops in.
  patch(
    picker.heads,
    chosen
      .slice(0, HEADS)
      .map((s) => h('span', { class: 'head-in', 'data-key': s.id, title: s.title }, sprite(s.id, { head: true }))),
    rest > 0 && h('span', { class: 'more', 'data-key': 'more' }, `+${rest}`),
  );
  picker.count.textContent = chosen.length
    ? plural(chosen.length, 'sessão na Torre', 'sessões na Torre')
    : 'Nenhuma sessão marcada';
}

/**
 * Redraws both sides, keeping the focus and the scroll where they were.
 * @param {Picker} picker
 */
function render(picker) {
  const focused = /** @type {HTMLElement | null} */ (document.activeElement)?.dataset.focus;
  // The rail scrolls down, or sideways on a narrow screen.
  const { scrollTop, scrollLeft } = picker.rail;
  const paneTop = picker.pane.scrollTop;
  const projects = projectsOf(listed(picker));
  const project = projects.find((p) => p.id === picker.view);

  picker.rail.replaceChildren(...rail(picker, projects).filter((node) => node instanceof Node));
  const content = picker.query ? found(picker) : project ? oneProject(picker, project) : openNow(picker);
  picker.pane.replaceChildren(...[content].flat(3).filter((node) => node instanceof Node));
  roster(picker);

  picker.rail.scrollTop = scrollTop;
  picker.rail.scrollLeft = scrollLeft;
  picker.pane.scrollTop = paneTop;
  if (focused)
    /** @type {HTMLElement | null} */ (dialog.querySelector(`[data-focus="${CSS.escape(focused)}"]`))?.focus();
}

/** @param {Picker} picker */
const header = (picker) =>
  h(
    'header',
    null,
    h('h2', null, 'O que a Torre deve acompanhar'),
    h('input', {
      type: 'search',
      placeholder: 'Buscar por sessão ou projeto',
      'aria-label': 'Buscar',
      oninput: (e) => {
        picker.query = e.target.value.trim().toLowerCase();
        render(picker);
        picker.pane.scrollTop = 0;
      },
    }),
  );

/** @param {Picker} picker */
function footer(picker) {
  const save = async () => {
    const body = picker.selection.toJSON();
    if (await act(() => api('/api/selection', { method: 'PUT', body }), 'Acompanhamento atualizado')) dialog.close();
  };
  return h(
    'footer',
    null,
    h('div', { class: 'roster', 'aria-live': 'polite' }, picker.heads, picker.count),
    h('button', { type: 'button', class: 'button quiet', onclick: () => dialog.close() }, 'Cancelar'),
    h('button', { type: 'button', class: 'button', onclick: save }, 'Salvar escolha'),
  );
}

export async function openPicker() {
  /** @type {CatalogView | null} */
  const catalog = await act(() => api('/api/catalog'));
  if (!catalog) return;
  const { sessions } = catalog;
  /** @type {Picker} */
  const picker = {
    sessions,
    selection: createSelection(catalog.selection, sessions),
    query: '',
    archived: false,
    // What is open right now is the likeliest thing to follow; without any, the latest project.
    view: sessions.some((s) => s.running) ? null : (projectsOf(sessions)[0]?.id ?? null),
    unfolded: new Set(),
    rail: h('nav', { class: 'rail', 'aria-label': 'Projetos' }),
    pane: h('div', { class: 'pane' }),
    heads: h('span', { class: 'heads', 'aria-hidden': 'true' }),
    count: h('span', { class: 'count' }),
  };
  dialog.replaceChildren(header(picker), h('div', { class: 'body' }, picker.rail, picker.pane), footer(picker));
  render(picker);
  dialog.showModal();
}
