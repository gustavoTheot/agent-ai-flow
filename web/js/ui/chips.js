/* Small labels for test results and facts about a piece of work. */
import { h } from '../lib/dom.js';
import { RESULT_LABEL, RESULT_MARK, testEntries } from '../lib/format.js';
import { factTexts } from '../lib/work.js';

/** @import { WorkSummary } from '../../../server/types.ts' */

/** @param {WorkSummary['tests']} tests */
export function testChips(tests) {
  const entries = testEntries(tests);
  if (!entries.length) return null;
  return h(
    'span',
    { class: 'chips' },
    entries.map(({ label, t }) => {
      const note = t.stale ? 'antes da última mudança no código' : RESULT_LABEL[t.result];
      return h(
        'span',
        { class: `chip ${t.stale ? 'stale' : t.result}`, title: `${label}: ${note}. ${t.detail || t.command}` },
        `${label} ${RESULT_MARK[t.result]}`,
        h('span', { class: 'visually-hidden' }, ` ${note}`),
      );
    }),
  );
}

/**
 * Reproduction, Jira and merge, for the drawer.
 * @param {WorkSummary} work
 */
export const facts = (work) => factTexts(work).map((text) => h('span', { class: 'chip' }, text));
