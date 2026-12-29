import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { classifyBash } from '../server/agents/shared/bash.ts';
import { judgeTests } from '../server/agents/shared/test-output.ts';
import { toolEvents } from '../server/agents/shared/tool-events.ts';
import { buildKeyIndex, explicitKeys } from '../server/flow/assign.ts';
import { asksForTesting, isDoneStatus, mentionsBug, reproductionSignal } from '../server/flow/signals.ts';
import { summarize } from '../server/flow/summary.ts';
import { applyRules } from '../server/rules.ts';
import type { Ev } from '../server/types.ts';

const staging = {
  testSteps: [{ id: 'staging', label: 'Staging', command: '^node .*\\bstaging\\b', skill: 'test-staging' }],
  investigationSkills: ['trace-run'],
  taskPrefixes: ['eng'],
};

afterEach(() => applyRules({}));

test("without rules, a team's own step is just a command", () => {
  assert.deepEqual(classifyBash('node scripts/staging-check.mjs').tests, []);
  assert.equal(toolEvents('Skill', { skill: 'test-staging' })[0].type, 'command');
});

test("a team's own test step is recognised by command and by skill, and judged by its exit code", () => {
  assert.deepEqual(applyRules(staging), []);
  assert.deepEqual(classifyBash('cd api && node scripts/staging-check.mjs').tests, ['staging']);
  assert.deepEqual(judgeTests(['staging'], 'Exit code 1\n3 failed', true).failed, ['staging']);

  const [step] = toolEvents('Skill', { skill: 'test-staging' });
  assert.deepEqual([step.type, step.text, step.extra?.kinds], ['test', 'Testando em Staging', ['staging']]);
  assert.equal(toolEvents('Skill', { skill: 'trace-run' })[0].type, 'probe');

  const work = summarize([{ type: 'test', at: 1, text: step.text, kinds: ['staging'], result: 'ran' } as Ev]);
  assert.equal(work.tests.staging?.label, 'Staging');
});

test('a task prefix from the rules is believed without a task tool', () => {
  applyRules(staging);
  const commit = { type: 'commit', at: 1, text: 'c', candidates: ['ENG-12', 'UTF-8'] } as Ev;
  assert.deepEqual(explicitKeys(commit, buildKeyIndex([[commit]])), ['ENG-12']);
});

test('what cannot be used in the rules is reported and left out', () => {
  const problems = applyRules({ testSteps: [{ id: 'x', command: '(' }, { label: 'y' }], taskPrefixes: 'ENG' });
  assert.equal(problems.length, 4);
  assert.deepEqual(classifyBash('node x.mjs').tests, []);
});

test('requests and replies are read in English too', () => {
  for (const text of ['there is an error on checkout', 'the form is not saving', 'login fails with 500'])
    assert.ok(mentionsBug(text), text);
  for (const text of ['test the new flow', 'can you verify it?', 'run the tests.'])
    assert.ok(asksForTesting(text), text);
  assert.ok(!asksForTesting('open cart.test.ts and rename the helper'));
  assert.equal(reproductionSignal('I was able to reproduce it.'), 'reproduced');
  assert.equal(reproductionSignal('I could not reproduce the issue.'), 'not_reproduced');
  assert.equal(reproductionSignal('The bug was not reproduced.'), 'not_reproduced');
  assert.equal(reproductionSignal('The build is reproducible now.'), null);
  assert.ok(isDoneStatus('Resolved') && isDoneStatus('Complete') && !isDoneStatus('Incomplete'));
});
