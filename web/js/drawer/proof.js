/* The rows that show the evidence: which tests ran and when each stage was reached. */
import { h } from '../lib/dom.js';
import { RESULT_LABEL, STAGE_LABEL, stamp, testEntries } from '../lib/format.js';
import { failedText, passedText, tally } from '../lib/work.js';
import { facts } from '../ui/chips.js';

/** @import { Stage, TestState, WorkSummary } from '../../../server/types.ts' */
/** @import { Child } from '../lib/dom.js' */
/** @import { Panel } from './panel.js' */

/**
 * @param {string} label
 * @param {TestState} t
 */
const testRow = (label, t) =>
  h(
    'li',
    null,
    h('strong', null, label),
    h('span', { class: `chip ${t.stale ? 'stale' : t.result}` }, t.stale ? 'desatualizado' : RESULT_LABEL[t.result]),
    h('span', null, t.detail || t.command, h('div', { class: 'muted' }, stamp(t.at))),
  );

/**
 * @param {Panel} panel
 * @param {WorkSummary} work
 */
export function testsFold(panel, work) {
  const rows = testEntries(work.tests);
  if (!rows.length) return null;
  const { total, failed, passed, running } = tally(work.tests);
  const gist = [failed && failedText(failed), running && 'rodando', passed && passedText(passed)].filter(Boolean);
  return panel.fold(
    'tests',
    'Testes',
    gist.join(', ') || (total ? 'rodaram' : 'de antes da última mudança'),
    () =>
      h(
        'ul',
        { class: 'proof' },
        rows.map(({ label, t }) => testRow(label, t)),
      ),
    failed ? 'bad' : passed ? 'good' : null,
  );
}

/**
 * @param {Panel} panel
 * @param {WorkSummary} work
 * @param {Child} [extra]
 */
export function stagesFold(panel, work, extra) {
  const rows = Object.entries(work.reached).sort(([, a], [, b]) => a.at - b.at);
  if (!rows.length) return null;
  return panel.fold('stages', 'Etapas', `desde ${stamp(rows[0][1].at)}`, () => [
    h(
      'ul',
      { class: 'proof' },
      rows.map(([stage, proof]) =>
        h(
          'li',
          null,
          h('span', { class: 'muted' }, stamp(proof.at)),
          h('strong', null, STAGE_LABEL[/** @type {Stage} */ (stage)]),
          h('span', null, proof.text),
        ),
      ),
    ),
    h('div', { class: 'chips' }, facts(work)),
    extra,
  ]);
}
