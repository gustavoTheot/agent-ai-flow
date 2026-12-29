/* Says which stage a piece of work is in, reading its events in order. */
import { rules } from '../rules.ts';
import type { Column, Ev, EvType, Stage, TestKind, WorkSummary } from '../types.ts';
import { asksForTesting, isDoneStatus, mentionsBug, reproductionSignal } from './signals.ts';

interface Progress {
  work: WorkSummary;
  /** The current request is about an error. */
  bug: boolean;
  /** The current request asks to check that something works. */
  testing: boolean;
  /** Code was already changed for it. */
  edited: boolean;
}

/** Longer requests start a new subject; short follow-ups ("sim", "pode fazer") keep the previous one. */
const NEW_SUBJECT = 80;

function reach({ work }: Progress, stage: Stage, event: Ev): void {
  work.reached[stage] = { at: event.at, text: event.text };
  work.stage = stage;
  work.stageAt = event.at;
}

function record({ work }: Progress, kind: TestKind, event: Ev): void {
  let result = event.result ?? 'ran';
  if (event.failedKinds) result = event.failedKinds.includes(kind) ? 'failed' : 'passed';
  const detail = result === 'failed' ? (event.detail ?? '') : '';
  const label = rules.testSteps.find((s) => s.id === kind)?.label;
  work.tests[kind] = { result, at: event.at, command: event.text, detail, stale: false, ...(label && { label }) };
}

/** Looking around means investigating, reproducing or testing, depending on what was asked. */
function inspect(progress: Progress, event: Ev): void {
  const { work, bug, testing, edited } = progress;
  if (edited) {
    if (event.type !== 'browser') return;
    record(progress, 'browser', event);
    reach(progress, 'testing', event);
  } else if (bug) {
    work.reproduction ??= 'attempted';
    reach(progress, 'reproduction', event);
  } else if (testing) {
    if (event.type === 'browser') record(progress, 'browser', event);
    reach(progress, 'testing', event);
  } else reach(progress, 'investigation', event);
}

const deliver = (progress: Progress, event: Ev) => reach(progress, 'delivery', event);

const STEPS: Partial<Record<EvType, (progress: Progress, event: Ev) => void>> = {
  prompt(progress, { text }) {
    if (mentionsBug(text)) {
      progress.bug = true;
      progress.edited = false;
    } else if (text.length > NEW_SUBJECT) progress.bug = false;
    if (asksForTesting(text)) progress.testing = true;
    else if (text.length > NEW_SUBJECT) progress.testing = false;
  },
  plan: (progress, event) => reach(progress, 'planning', event),
  read(progress, event) {
    const { work, bug, testing, edited } = progress;
    if (!edited && !testing) reach(progress, bug && work.reproduction ? 'reproduction' : 'investigation', event);
  },
  probe: inspect,
  browser: inspect,
  test(progress, event) {
    for (const kind of event.kinds ?? []) record(progress, kind, event);
    if (!progress.edited && progress.bug) {
      progress.work.reproduction ??= 'attempted';
      reach(progress, 'reproduction', event);
    } else reach(progress, 'testing', event);
  },
  edit(progress, event) {
    progress.edited = true;
    for (const state of Object.values(progress.work.tests)) if (state) state.stale = true;
    reach(progress, 'development', event);
  },
  commit(progress, event) {
    progress.work.committed = true;
    deliver(progress, event);
  },
  push(progress, event) {
    progress.work.pushed = true;
    deliver(progress, event);
  },
  pr(progress, event) {
    const { prs } = progress.work;
    if (event.url && !prs.some((p) => p.url === event.url)) {
      prs.push({ url: event.url, label: event.text.replace(/^Abriu /, '') });
    }
    deliver(progress, event);
  },
  merge(progress, event) {
    progress.work.merged = true;
    reach(progress, 'done', event);
  },
  jira_create({ work }, event) {
    work.jiraCreated = true;
    work.jiraSummary = event.summary ?? work.jiraSummary;
  },
  jira_update({ work }) {
    work.jiraUpdates += 1;
  },
  jira_status(progress, event) {
    progress.work.jiraUpdates += 1;
    progress.work.jiraStatus = event.status ?? progress.work.jiraStatus;
    if (isDoneStatus(event.status)) reach(progress, 'done', event);
  },
  jira_seen({ work }, event) {
    work.jiraStatus = event.status ?? work.jiraStatus;
    work.jiraSummary ??= event.summary ?? null;
  },
  reply({ work, bug }, event) {
    const signal = bug ? reproductionSignal(event.text) : null;
    if (signal) work.reproduction = signal;
  },
};

const emptyWork = (): WorkSummary => ({
  stage: null,
  stageAt: 0,
  reached: {},
  tests: {},
  reproduction: null,
  jiraCreated: false,
  jiraUpdates: 0,
  jiraStatus: null,
  jiraSummary: null,
  committed: false,
  pushed: false,
  prs: [],
  merged: false,
  lastAt: 0,
});

export function summarize(input: Ev[]): WorkSummary {
  const progress: Progress = { work: emptyWork(), bug: false, testing: false, edited: false };
  for (const event of [...input].sort((a, b) => a.at - b.at)) {
    progress.work.lastAt = Math.max(progress.work.lastAt, event.at);
    STEPS[event.type]?.(progress, event);
  }
  return progress.work;
}

/** The stage a task was in before it got to done. */
function stageBeforeDone(work: WorkSummary): Stage | null {
  if (work.stage !== 'done') return work.stage;
  const earlier = Object.entries(work.reached).filter(([stage]) => stage !== 'done');
  return (earlier.sort(([, a], [, b]) => b.at - a.at)[0]?.[0] as Stage | undefined) ?? null;
}

export function columnOf(work: WorkSummary, manualDone: boolean | null): Column {
  if (manualDone === true) return 'done';
  const done = work.merged || isDoneStatus(work.jiraStatus) || work.stage === 'done';
  if (done && manualDone !== false) return 'done';
  // A reopened task goes back to where it was.
  const stage = stageBeforeDone(work);
  if (!stage || stage === 'done') return 'backlog';
  return stage === 'reproduction' ? 'investigation' : stage;
}
