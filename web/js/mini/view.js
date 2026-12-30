/* What the mini panel draws. Only presentation: the digest comes ready from lib/mini.js. */
import { icon } from '../art/icons.js';
import { sprite } from '../art/sprite.js';
import { h } from '../lib/dom.js';
import { plural, STAGE_LABEL, STATE_LABEL } from '../lib/format.js';
import { STAGES } from '../lib/work.js';

/** @import { MiniDigest, MiniRow } from '../lib/mini.js' */

/**
 * @typedef {object} MiniActions
 * @property {(id: string) => void} openSession
 * @property {() => void} openTorre
 * @property {(ids: string[]) => void} [reorder]
 * @property {(manual: boolean) => void} [setManual]
 * @property {() => void} [close]
 * @property {() => void} [drag]
 */

/**
 * @param {string} cls
 * @param {string} mark
 * @param {number} n
 * @param {string} label
 */
const counter = (cls, mark, n, label) =>
  h('span', { class: `mini-count ${cls}${n ? '' : ' zero'}`, title: label }, h('b', null, mark), ` ${n}`);

/** @param {MiniRow} row */
const progressBar = (row) =>
  h(
    'span',
    {
      class: 'mini-progress',
      title: row.stage ? `Etapa: ${STAGE_LABEL[row.stage]}` : 'Sem etapa ainda',
      'aria-hidden': 'true',
    },
    STAGES.map((st, i) => {
      const cls = i === row.stageIndex ? 'current' : i < row.stageIndex || row.reached[i] ? 'done' : '';
      return h('span', { class: `mini-seg ${cls} at-${st}` });
    }),
  );

/** @param {MiniRow['tests']} tests */
const testBadge = (tests) => {
  if (tests.failed) return h('span', { class: 'mini-chip fail', title: 'Testes falhando' }, `✕ ${tests.failed}`);
  if (tests.running) return h('span', { class: 'mini-chip run', title: 'Testes rodando' }, '… testes');
  if (tests.passed) return h('span', { class: 'mini-chip pass', title: 'Testes passando' }, `✓ ${tests.passed}`);
  return null;
};

/**
 * @param {MiniRow} row
 * @param {MiniActions} actions
 * @param {number} index
 * @param {MiniRow[]} all
 */
const rowView = (row, actions, index, all) => {
  const canMove = Boolean(actions.reorder) && all.length > 1;
  /** @param {KeyboardEvent} e */
  const onHandleKey = (e) => {
    if (!actions.reorder || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    const step = e.key === 'ArrowUp' ? -1 : 1;
    const next = index + step;
    if (next < 0 || next >= all.length) return;
    e.preventDefault();
    e.stopPropagation();
    const ids = all.map((r) => r.id);
    ids.splice(index, 1);
    ids.splice(next, 0, row.id);
    actions.reorder(ids);
  };
  return h(
    'li',
    { 'data-key': row.id },
    h(
      'button',
      {
        type: 'button',
        class: `mini-card ${row.state}`,
        title: `${row.title} (${row.project}): ${STATE_LABEL[row.state]}`,
        onclick: () => actions.openSession(row.id),
      },
      h(
        'div',
        { class: 'mini-card-top' },
        canMove &&
          h(
            'span',
            {
              class: 'mini-handle',
              role: 'button',
              tabindex: '0',
              'aria-label': `Mover ${row.title}`,
              title: 'Arraste para mudar a prioridade (ou use ↑/↓)',
              onclick: (e) => e.stopPropagation(),
              onkeydown: onHandleKey,
            },
            '⋮⋮',
          ),
        sprite(row.id, { state: row.state, stage: row.stage, head: true }),
        h(
          'div',
          { class: 'mini-who' },
          h('span', { class: 'mini-name' }, row.title),
          h(
            'span',
            { class: 'mini-meta' },
            row.project,
            row.branch && ` · ${row.branch}`,
            row.when && ` · ${row.when}`,
          ),
        ),
        h(
          'span',
          { class: `mini-status ${row.state}` },
          (row.state === 'working' || row.state === 'needs_you') &&
            h('span', { class: 'mini-pulse', 'aria-hidden': 'true' }),
          row.statusLabel,
        ),
      ),
      h(
        'div',
        { class: 'mini-card-mid' },
        progressBar(row),
        h('span', { class: 'mini-stage' }, row.stage ? STAGE_LABEL[row.stage] : 'Início'),
        testBadge(row.tests),
      ),
      h('p', { class: 'mini-detail' }, row.detail),
      row.state === 'needs_you' && h('span', { class: 'mini-cta' }, 'Clique para confirmar e continuar →'),
      row.step && h('p', { class: 'mini-step' }, `Passo: ${row.step}`),
    ),
  );
};

/**
 * @param {MiniDigest} digest
 * @param {MiniActions} actions
 */
export function miniView(digest, actions) {
  const { counts, rows, hidden, tone } = digest;
  /** @param {MouseEvent} e */
  const startDrag = (e) => {
    if (!actions.drag || e.button !== 0) return;
    if (/** @type {Element | null} */ (e.target)?.closest('button')) return;
    actions.drag();
  };
  const firstAsking = rows.find((r) => r.state === 'needs_you' || r.state === 'error');
  return [
    h(
      'header',
      {
        class: `mini-head ${tone}${actions.drag ? ' draggable' : ''}`,
        'data-key': 'head',
        onmousedown: actions.drag ? startDrag : undefined,
      },
      actions.close && sprite('torre', { state: 'plain', head: true }),
      counter('asking', '!', counts.asking, 'Aguardam sua confirmação'),
      counter('working', '…', counts.working, 'Trabalhando'),
      counter('unseen', '✓', counts.unseen, 'Terminaram sem você ver'),
      h(
        'div',
        { class: 'mini-head-actions' },
        h(
          'button',
          { type: 'button', class: 'mini-open', title: 'Abrir Torre no navegador', onclick: actions.openTorre },
          'Abrir',
        ),
        actions.close &&
          h(
            'button',
            {
              type: 'button',
              class: 'mini-close',
              title: 'Fechar mini painel',
              'aria-label': 'Fechar',
              onclick: actions.close,
            },
            icon('close'),
          ),
      ),
    ),
    counts.asking > 0 &&
      h(
        'button',
        {
          type: 'button',
          class: 'mini-alert',
          'data-key': 'alert',
          onclick: () => (firstAsking ? actions.openSession(firstAsking.id) : actions.openTorre()),
        },
        h('span', { class: 'mini-pulse', 'aria-hidden': 'true' }),
        h(
          'span',
          { class: 'mini-alert-text' },
          `${plural(counts.asking, 'agente aguarda', 'agentes aguardam')} sua confirmação`,
        ),
        h('span', { class: 'mini-alert-go' }, 'Confirmar →'),
      ),
    digest.manual &&
      actions.setManual &&
      h(
        'div',
        { class: 'mini-order-bar', 'data-key': 'order-bar' },
        h('span', null, 'Minha ordem'),
        h(
          'button',
          { type: 'button', class: 'mini-order-reset', onclick: () => actions.setManual?.(false) },
          'Por urgência',
        ),
      ),
    rows.length
      ? h(
          'ol',
          { class: 'mini-list', 'data-key': 'list' },
          rows.map((row, i) => rowView(row, actions, i, rows)),
        )
      : h(
          'p',
          { class: 'mini-empty', 'data-key': 'empty' },
          counts.total ? 'Tudo tranquilo por aqui.' : 'Nenhuma sessão acompanhada.',
        ),
    hidden > 0 && h('p', { class: 'mini-more', 'data-key': 'more' }, `+${hidden} sessões ativas na Torre`),
  ];
}
