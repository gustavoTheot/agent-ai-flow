/* What the front-end says about a piece of work, and what it reads from the address. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TaskView, TestState } from '../server/types.ts';
import { parseHash } from '../web/js/lib/route.js';
import { currentStage, currentStep, factTexts, reachedStations, shortPr, tally, taskName } from '../web/js/lib/work.js';
import { work } from './fixtures.ts';

const ran = (result: TestState['result'], stale = false): TestState => ({
  result,
  stale,
  at: 1,
  command: 'npm test',
  detail: '',
});

test('reproducing is part of investigating and a merge means done', () => {
  assert.equal(currentStage(work({ stage: 'reproduction' })), 'investigation');
  assert.equal(currentStage(work({ stage: 'testing', merged: true })), 'done');
  const reached = reachedStations(work({ reached: { reproduction: { at: 1, text: '' } } }));
  assert.ok(reached.has('investigation'));
});

test('results older than the last change to the code do not count', () => {
  const counts = tally({ types: ran('passed'), lint: ran('failed', true), unit: ran('failed') });
  assert.deepEqual(counts, { total: 2, failed: 1, passed: 1, running: 0 });
});

test('the facts about a task are short sentences', () => {
  const facts = factTexts(work({ jiraCreated: true, jiraUpdates: 2, jiraStatus: 'Em teste', merged: true }));
  assert.deepEqual(facts, ['Jira: Em teste', 'Task criada, atualizada 2×', 'Merge feito']);
  assert.deepEqual(factTexts(work()), []);
});

test('names are cut to what identifies them', () => {
  const task = { key: null, branch: 'fix/login' } as TaskView;
  assert.equal(taskName(task), 'login');
  assert.equal(shortPr('torre PR #12'), 'PR #12');
  assert.equal(shortPr('alguma coisa', 'PR'), 'PR');
  const checklist = [
    { content: 'ler', status: 'completed' as const },
    { content: 'testar', status: 'in_progress' as const },
  ];
  assert.equal(currentStep(checklist), 'Passo 2 de 2: testar');
  assert.equal(currentStep([]), null);
});

test('the address says which view and what is in the drawer', () => {
  assert.deepEqual(parseHash(''), { view: 'agora', detail: null });
  assert.deepEqual(parseHash('#tarefas/t/branch%3Afix'), {
    view: 'tarefas',
    detail: { kind: 'task', id: 'branch:fix' },
  });
  assert.deepEqual(parseHash('#nada/x/1'), { view: 'agora', detail: null });
});
