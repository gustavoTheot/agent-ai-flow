import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TranscriptParser } from '../server/agents/claude/parser.ts';
import { classifyBash } from '../server/agents/shared/bash.ts';
import { judgeTests } from '../server/agents/shared/test-output.ts';
import { assignWork, buildKeyIndex } from '../server/flow/assign.ts';
import { columnOf, summarize } from '../server/flow/summary.ts';
import { buildState } from '../server/flow/view.ts';

let clock = Date.parse('2026-01-10T12:00:00Z');
let seq = 0;
const stamp = () => {
  clock += 1000;
  return new Date(clock).toISOString();
};

/* Synthetic transcript records, shaped like Claude Code's. */
const prompt = (text: string) => ({
  type: 'user',
  uuid: `u${++seq}`,
  timestamp: stamp(),
  origin: { kind: 'human' },
  message: { content: text },
});
function call(
  parser: TranscriptParser,
  name: string,
  input: object,
  output = 'ok',
  extra: { error?: boolean; branch?: string } = {},
) {
  const id = `toolu_${++seq}`;
  const base = { cwd: '/repo', gitBranch: extra.branch ?? 'develop' };
  parser.record({
    ...base,
    type: 'assistant',
    uuid: `a${seq}`,
    timestamp: stamp(),
    message: { content: [{ type: 'tool_use', id, name, input }] },
  });
  parser.record({
    ...base,
    type: 'user',
    uuid: `r${seq}`,
    timestamp: stamp(),
    message: { content: [{ type: 'tool_result', tool_use_id: id, content: output, is_error: extra.error }] },
  });
}
const workOf = (parser: TranscriptParser) => assignWork('s1', parser.events, buildKeyIndex([parser.events]));

test('a chained command only fails the kind whose output shows the failure', () => {
  const kinds = classifyBash('npx tsc --noEmit && npm run lint; npm run test && npm run build').tests;
  assert.deepEqual([...kinds].sort(), ['build', 'lint', 'types', 'unit']);
  const verdict = judgeTests(kinds, 'Tests  8 failed | 1089 passed\n✓ built in 38s', false);
  assert.deepEqual(verdict.failed, ['unit']);
  assert.match(verdict.detail, /8 failed/);
});

test('words inside strings and heredocs are not read as commands', () => {
  assert.deepEqual(classifyBash('git commit -m "npm test && npm run build"').tests, []);
  assert.deepEqual(classifyBash("python3 - <<'EOF'\nnpm test\nEOF").tests, []);
  assert.equal(classifyBash('git commit -m "fix(x): algo"').commit, 'fix(x): algo');
  assert.equal(classifyBash('git push -u origin fix/a -o merge_request.create').pushBranch, 'fix/a');
});

test('a bug report that is exercised before editing counts as reproduction, then moves on', () => {
  const p = new TranscriptParser();
  p.record(prompt('A tela de pagamentos está dando erro 500'));
  call(p, 'mcp__x__query_logs', {});
  assert.equal(summarize(p.events).stage, 'reproduction');
  call(p, 'Edit', { file_path: '/repo/src/pay.ts' });
  call(p, 'Bash', { command: 'npx vitest run' }, 'Tests 3 passed');
  const work = summarize(p.events);
  assert.equal(work.stage, 'testing');
  assert.equal(work.tests.unit?.result, 'passed');
  assert.ok(work.reached.reproduction && work.reached.development);
});

test('editing after a test marks it as stale', () => {
  const p = new TranscriptParser();
  p.record(prompt('adiciona o filtro'));
  call(p, 'Bash', { command: 'npm test' }, 'ok');
  call(p, 'Edit', { file_path: '/repo/a.ts' });
  assert.equal(summarize(p.events).tests.unit?.stale, true);
});

test('when asked to test, browsing without edits is the testing stage', () => {
  const p = new TranscriptParser();
  p.record(prompt('o back subiu, teste para ver se está tudo ok'));
  call(p, 'mcp__Claude_Browser__computer', { action: 'screenshot' });
  assert.equal(summarize(p.events).stage, 'testing');
});

test('work done before the Jira task exists is attached to the task', () => {
  const p = new TranscriptParser();
  p.record(prompt('adiciona exportação em CSV'));
  call(p, 'Edit', { file_path: '/repo/export.ts' });
  p.record(prompt('cria a task no Jira'));
  call(p, 'mcp__jira__createJiraIssue', { summary: 'Exportação em CSV' }, '{"data":{"key":"APP-10"}}');
  const groups = workOf(p);
  assert.deepEqual([...groups.keys()], ['APP-10']);
  const work = summarize(groups.get('APP-10')!);
  assert.equal(work.stage, 'development');
  assert.equal(work.jiraCreated, true);
  assert.equal(work.jiraSummary, 'Exportação em CSV');
});

test('a task opened to document a pushed branch takes over that branch', () => {
  const p = new TranscriptParser();
  const branch = 'feat/bloqueios';
  p.record(prompt('faz a tela de bloqueios'));
  call(p, 'Edit', { file_path: '/repo/b.ts' }, 'ok', { branch });
  call(
    p,
    'Bash',
    { command: `git push -u origin ${branch} -o merge_request.create` },
    'remote: https://gitlab.com/g/r/-/merge_requests/7',
    { branch },
  );
  p.record(prompt('cria a task'));
  call(p, 'mcp__jira__createJiraIssue', { summary: 'Bloqueios' }, '{"data":{"key":"APP-11"}}');
  const groups = workOf(p);
  assert.deepEqual([...groups.keys()], ['APP-11']);
  const work = summarize(groups.get('APP-11')!);
  assert.equal(work.prs[0].label, 'r MR !7');
  assert.equal(columnOf(work, null), 'delivery');
});

test('finishing in Jira or marking by hand moves the task to done', () => {
  const p = new TranscriptParser();
  call(p, 'mcp__jira__transitionJiraIssue', { issueIdOrKey: 'APP-12', transitionName: 'Itens concluídos' });
  assert.equal(columnOf(summarize(p.events), null), 'done');
  assert.equal(columnOf(summarize(p.events), false), 'backlog');
});

test('a failed Jira call is not reported as an update', () => {
  const p = new TranscriptParser();
  call(
    p,
    'mcp__jira__transitionJiraIssue',
    { issueIdOrKey: 'APP-13', transitionName: 'Concluído' },
    'Transition not found',
    { error: true },
  );
  assert.equal(p.events.length, 0);
});

test('an unanswered question stays open until its answer arrives', () => {
  const p = new TranscriptParser();
  p.record({
    type: 'assistant',
    uuid: 'q',
    timestamp: stamp(),
    message: {
      content: [
        {
          type: 'tool_use',
          id: 'tq',
          name: 'AskUserQuestion',
          input: { questions: [{ question: 'Qual módulo?', options: [{ label: 'A' }] }] },
        },
      ],
    },
  });
  assert.equal(p.events[0].answered, false);
  p.record({
    type: 'user',
    uuid: 'qr',
    timestamp: stamp(),
    message: { content: [{ type: 'tool_result', tool_use_id: 'tq', content: 'A' }] },
  });
  assert.equal(p.events[0].answered, true);
});

test('the checklist follows incremental updates', () => {
  const p = new TranscriptParser();
  call(p, 'mcp__ccd_turn__update_plan', {
    items: [
      { content: 'a', status: 'in_progress' },
      { content: 'b', status: 'pending' },
    ],
  });
  call(p, 'mcp__ccd_turn__update_plan', { advance: true });
  assert.deepEqual(
    p.checklist.map((i) => i.status),
    ['completed', 'in_progress'],
  );
});

test('a follow-up that only tests stays with the task it follows', () => {
  const p = new TranscriptParser();
  p.record(prompt('corrige o card da APP-20'));
  call(p, 'mcp__jira__editJiraIssue', { issueIdOrKey: 'APP-20' });
  call(p, 'Edit', { file_path: '/repo/card.ts' });
  p.record(prompt('o back subiu, testa pra ver se está ok'));
  call(p, 'mcp__Claude_Browser__computer', { action: 'screenshot' });
  const groups = workOf(p);
  assert.deepEqual([...groups.keys()], ['APP-20']);
  assert.equal(summarize(groups.get('APP-20')!).stage, 'testing');
});

/** A followed session made of one parsed conversation. */
function loaded(title: string, main: TranscriptParser) {
  const ref = {
    id: 's1',
    agent: 'claude',
    nativeId: 's1',
    title,
    cwd: '/repo',
    projectId: '/repo',
    projectName: 'repo',
    archived: false,
    createdAt: 0,
    lastActivityAt: 0,
  };
  const agent = { id: 'claude', name: 'Claude Code', open: null, newSession: false, send: false };
  return { ref, agent, resume: null, main, subagents: [] };
}

test('a task closed or reopened by hand shows the same stage on its session', () => {
  const p = new TranscriptParser();
  p.record(prompt('adiciona o filtro'));
  call(p, 'Edit', { file_path: '/repo/a.ts' }, 'ok', { branch: 'feat/filtro' });
  const session = loaded('Filtro', p);
  const stateWith = (done: Record<string, boolean>) =>
    buildState([session], new Map(), {
      projects: [],
      sessions: [],
      excluded: [],
      followForks: [],
      dismissed: {},
      done,
      order: [],
    });
  const taskId = stateWith({}).sessions[0].currentTaskId!;
  assert.equal(stateWith({}).sessions[0].work.stage, 'development');
  assert.equal(stateWith({ [taskId]: true }).sessions[0].work.stage, 'done');
  assert.equal(stateWith({ [taskId]: false }).sessions[0].work.stage, 'development');
});

test('a task that Jira shows as finished is done on the card too, not only on the board', () => {
  const p = new TranscriptParser();
  p.record(prompt('adiciona o link'));
  call(p, 'Edit', { file_path: '/repo/a.ts' }, 'ok', { branch: 'fix/link' });
  call(p, 'mcp__jira__editJiraIssue', { issueIdOrKey: 'APP-40' }, 'ok', { branch: 'fix/link' });
  call(p, 'Bash', { command: 'git push origin fix/link' }, 'ok', { branch: 'fix/link' });
  call(p, 'mcp__jira__getJiraIssue', { issueIdOrKey: 'APP-40' }, '{"status":{"name":"Concluído"}}', {
    branch: 'fix/link',
  });
  const session = loaded('Link', p);
  const settings = { projects: [], sessions: [], excluded: [], followForks: [], dismissed: {}, done: {}, order: [] };
  const { sessions, tasks } = buildState([session], new Map(), settings);
  assert.equal(tasks[0].column, 'done');
  assert.equal(sessions[0].work.stage, 'done');
  assert.equal(sessions[0].work.reached.done?.text, 'Jira: Concluído');
});

test('the status of a transition is read from the answer when the request only had its number', () => {
  const p = new TranscriptParser();
  p.record(prompt('pode finalizar a task'));
  const answer =
    '{"data":{"message":"Issue APP-50 transitioned successfully","transitionId":31,"statusName":"Concluído"}}';
  call(p, 'mcp__jira__transitionJiraIssue', { issueIdOrKey: 'APP-50', transition: { id: '31' } }, answer);
  const work = summarize(p.events);
  assert.equal(work.jiraStatus, 'Concluído');
  assert.equal(work.stage, 'done');
  assert.equal(p.events.at(-1)?.text, 'Moveu APP-50 para Concluído');
});

test('code written through the shell counts as an edit, scratch files do not', () => {
  const edits = (command: string) => classifyBash(command).edits;
  assert.deepEqual(edits("cd /repo/src && cat > dtos/export.ts <<'EOF'\nexport {}\nEOF"), ['dtos/export.ts']);
  assert.deepEqual(edits("cat <<'EOF' >> src/a.css\n.a {}\nEOF"), ['src/a.css']);
  assert.deepEqual(edits("sed -i 's/a/b/' src/a.ts src/b.ts"), ['src/a.ts', 'src/b.ts']);
  assert.deepEqual(edits('git mv src/index.tsx src/exports.tsx'), ['src/exports.tsx']);
  const script = "python3 - <<'EOF'\np='src/pay.ts'\ns=open(p).read()\nopen(p,'w').write(s)\nEOF";
  assert.deepEqual(edits(script), ['src/pay.ts']);
  // Reading, temporary folders and tool settings are not work on the code.
  assert.deepEqual(edits("python3 - <<'EOF'\nprint(open('src/pay.ts').read())\nEOF"), []);
  assert.deepEqual(edits("cd /tmp/claude-1/scratchpad/mock && cat > server.py <<'EOF'\nx\nEOF"), []);
  assert.deepEqual(edits("cat > /tmp/notes.md <<'EOF'\nx\nEOF\nnpm test > result.json"), []);
  assert.deepEqual(edits("python3 - <<'EOF'\nopen('.claude/launch.json','w').write('{}')\nEOF"), []);
  const report =
    "python3 - <<'EOF'\nfor f in ['src/a.ts']: pass\nopen('/tmp/out.txt','w').write(name.endswith('.json'))\nEOF";
  assert.deepEqual(edits(report), []);
});

test('a chain that wrote code and then failed still counts the edit', () => {
  const p = new TranscriptParser();
  p.record(prompt('escreve o teste e roda'));
  const command = "cat > src/a.test.ts <<'EOF'\nx\nEOF\nnpx vitest run";
  call(p, 'Bash', { command }, 'Tests 1 failed', { error: true });
  const work = summarize(p.events);
  assert.ok(work.reached.development);
  assert.equal(work.tests.unit?.result, 'failed');
  assert.equal(work.tests.unit?.stale, false);
});
