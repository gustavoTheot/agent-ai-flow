/* What a summary of work says, in words. No DOM here, so it is tested without a browser. */
import { plural, REPRODUCTION_LABEL } from './format.js';

/** @import { ChecklistItem, TaskView, WorkSummary } from '../../../server/types.ts' */

/** The stations of the timeline, in order. */
export const STAGES = /** @type {const} */ ([
  'planning',
  'investigation',
  'development',
  'testing',
  'delivery',
  'done',
]);

/** @typedef {typeof STAGES[number]} Station */

/**
 * The station of the timeline where the work is now.
 * @param {WorkSummary} work
 * @returns {Station | null}
 */
export function currentStage(work) {
  if (work.merged) return 'done';
  return work.stage === 'reproduction' ? 'investigation' : work.stage;
}

/**
 * The stations the work has been through.
 * @param {WorkSummary} work
 */
export function reachedStations(work) {
  const reached = new Set(Object.keys(work.reached));
  if (reached.has('reproduction')) reached.add('investigation');
  if (work.merged) reached.add('done');
  return reached;
}

/**
 * The results that still hold: those older than the last change to the code do not count.
 * @param {WorkSummary['tests']} tests
 */
export function tally(tests) {
  const fresh = Object.values(tests).flatMap((t) => (t && !t.stale ? [t] : []));
  const count = (/** @type {string} */ result) => fresh.filter((t) => t.result === result).length;
  return { total: fresh.length, failed: count('failed'), passed: count('passed'), running: count('running') };
}

/** @param {number} n */
export const failedText = (n) => plural(n, 'falhou', 'falharam');

/** @param {number} n */
export const passedText = (n) => plural(n, 'passou', 'passaram');

/**
 * What happened to the Jira task, as a sentence.
 * @param {WorkSummary} work
 */
export function jiraNote(work) {
  const updated = work.jiraUpdates > 0 && `atualizada ${work.jiraUpdates}×`;
  if (work.jiraCreated) return updated ? `Task criada, ${updated}` : 'Task criada';
  return updated ? `Task ${updated}` : null;
}

/**
 * Reproduction, Jira and merge, as short statements.
 * @param {WorkSummary} work
 * @returns {string[]}
 */
export const factTexts = (work) =>
  [
    work.reproduction && REPRODUCTION_LABEL[work.reproduction],
    work.jiraStatus && `Jira: ${work.jiraStatus}`,
    jiraNote(work),
    work.merged && 'Merge feito',
  ].flatMap((text) => text || []);

/** @param {TaskView} task */
export const taskName = (task) => task.key ?? task.branch?.split('/').at(-1) ?? 'Sem task';

/**
 * "PR #12" or "MR !7", without the repository name.
 * @param {string} label
 * @param {string} [otherwise]
 */
export const shortPr = (label, otherwise = label) => label.match(/(PR #|MR !)\d+$/)?.[0] ?? otherwise;

/**
 * Which step of its checklist a session is on; null when it is on none.
 * @param {ChecklistItem[]} checklist
 */
export function currentStep(checklist) {
  const i = checklist.findIndex((item) => item.status === 'in_progress');
  return i < 0 ? null : `Passo ${i + 1} de ${checklist.length}: ${checklist[i].content}`;
}
