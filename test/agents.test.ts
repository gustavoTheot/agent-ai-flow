/* The adapters of the other agents, over files built here: the format of each one, and all of them together. */
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

const dir = await mkdtemp(path.join(tmpdir(), 'torre-agents-'));
const project = path.join(dir, 'my-shop');

// Paths are read when the modules load, so the environment is set before importing them.
Object.assign(process.env, {
  CLAUDE_CONFIG_DIR: path.join(dir, 'claude'),
  TORRE_DESKTOP_DIR: path.join(dir, 'desktop'),
  TORRE_HOME: path.join(dir, 'torre'),
  TORRE_CURSOR_DIR: path.join(dir, 'cursor'),
  CODEX_HOME: path.join(dir, 'codex'),
  TORRE_GEMINI_DIR: path.join(dir, 'gemini'),
});

const { CursorParser } = await import('../server/agents/cursor/parser.ts');
const { CodexParser } = await import('../server/agents/codex/parser.ts');
const { OpenParser } = await import('../server/agents/open/parser.ts');
const { AntigravityParser } = await import('../server/agents/antigravity/parser.ts');
const { summarize } = await import('../server/flow/summary.ts');
const { Store } = await import('../server/store.ts');

after(() => rm(dir, { recursive: true, force: true }));

const jsonl = (records: object[]) => `${records.map((r) => JSON.stringify(r)).join('\n')}\n`;
const feed = <T extends { line(raw: string): void }>(parser: T, records: object[]): T => {
  for (const record of records) parser.line(JSON.stringify(record));
  return parser;
};

/* Cursor */
const asked = (text: string) => ({ role: 'user', message: { content: [{ type: 'text', text }] } });
const request = (text: string) =>
  asked(`<timestamp>Thursday, Jul 30, 2026, 8:53 AM (UTC-3)</timestamp>\n<user_query>\n${text}\n</user_query>`);
const answer = (...content: object[]) => ({ role: 'assistant', message: { content } });
const said = (text: string) => ({ type: 'text', text });
const used = (name: string, input: object) => ({ type: 'tool_use', name, input });

const cursorChat = [
  request('adiciona o cupom'),
  answer(said('Vou ver o código.\n\n[REDACTED]'), used('StrReplace', { path: `${project}/src/cart.ts` })),
  answer(used('Shell', { command: 'npm test', description: 'Roda os testes' })),
  answer(used('TodoWrite', { merge: false, todos: [{ id: '1', content: 'Cupom', status: 'in_progress' }] })),
  answer(used('TodoWrite', { merge: true, todos: [{ id: '1', status: 'completed' }] })),
  answer(said('[REDACTED]')),
  asked('<user_query>\nBriefly inform the user about the task result and finish.\n</user_query>'),
];

test('Cursor: only what the person asked is a request, and a test without output has no verdict', () => {
  const parser = feed(new CursorParser({ file: '/x/abc.jsonl', subagent: false, startedAt: 0 }), cursorChat);
  const of = (type: string) => parser.events.filter((e) => e.type === type);
  assert.deepEqual(
    of('prompt').map((e) => e.text),
    ['adiciona o cupom'],
  );
  assert.deepEqual(
    of('reply').map((e) => e.text),
    ['Vou ver o código.'],
  );
  assert.equal(of('prompt')[0].at, Date.parse('2026-07-30T11:53:00Z') + 1);
  assert.equal(of('edit')[0].text, 'Editando cart.ts');
  assert.equal(summarize(parser.events).tests.unit?.result, 'ran');
  assert.deepEqual(parser.checklist, [{ content: 'Cupom', status: 'completed' }]);
});

test('Cursor: a question waits for the person until something else is written', () => {
  const parser = feed(new CursorParser({ file: '/x/abc.jsonl', subagent: false, startedAt: 0 }), [
    request('escolhe a lib'),
    answer(used('AskQuestion', { questions: [{ prompt: 'Qual?', options: [{ label: 'A' }] }] })),
  ]);
  const question = parser.events.find((e) => e.type === 'question')!;
  assert.equal(question.answered, false);
  assert.deepEqual([question.text, question.options], ['Qual?', ['A']]);
  feed(parser, [request('A')]);
  assert.equal(question.answered, true);
});

/* Codex */
const at = '2026-07-30T12:00:00.000Z';
const line = (type: string, payload: object) => ({ timestamp: at, type, payload });
const item = (payload: object) => line('response_item', payload);
const run = (id: string, cmd: string, output: string) => [
  item({ type: 'function_call', name: 'exec_command', call_id: id, arguments: JSON.stringify({ cmd }) }),
  item({ type: 'function_call_output', call_id: id, output }),
];
const patch = '*** Begin Patch\n*** Update File: src/cart.ts\n@@\n*** Add File: src/coupon.ts\n*** End Patch';
const codexChat = [
  line('session_meta', { id: 'c1', cwd: project, timestamp: at, git: { branch: 'feat/cupom' } }),
  line('event_msg', { type: 'user_message', message: 'adiciona o cupom' }),
  item({ type: 'custom_tool_call', name: 'apply_patch', call_id: 'p1', input: patch }),
  ...run('r1', 'npm test', 'Process exited with code 1\nOutput:\nTests 2 failed'),
  ...run('r2', 'npm run lint', 'Process exited with code 0\nOutput:\nok'),
  ...run('r3', 'npm run build', 'built'),
  item({
    type: 'function_call',
    name: 'update_plan',
    call_id: 'u1',
    arguments: JSON.stringify({ plan: [{ step: 'Cupom', status: 'pending' }] }),
  }),
  line('event_msg', { type: 'agent_message', message: 'Feito.' }),
];

test('Codex: patches are edits and the exit code decides each test', () => {
  const parser = feed(new CodexParser({ file: '/x/rollout-1.jsonl', subagent: false }), codexChat);
  const work = summarize(parser.events);
  assert.equal(parser.branch, 'feat/cupom');
  assert.deepEqual(
    parser.events.filter((e) => e.type === 'edit').map((e) => e.text),
    ['Editando cart.ts', 'Editando coupon.ts'],
  );
  assert.equal(work.tests.unit?.result, 'failed');
  assert.equal(work.tests.lint?.result, 'passed');
  // No exit code in the output, so it only ran.
  assert.equal(work.tests.build?.result, 'ran');
  assert.deepEqual(parser.checklist, [{ content: 'Cupom', status: 'pending' }]);
});

/* Open format */
const openChat = [
  { type: 'session', agent: 'Aider', title: 'Cupom', cwd: project },
  { type: 'prompt', at, text: 'adiciona o cupom' },
  { type: 'tool', at, id: 't', name: 'Bash', input: { command: 'gh pr create' } },
  { type: 'result', at, id: 't', output: 'https://github.com/me/shop/pull/3', failed: false },
  { type: 'pr', at, url: 'javascript:alert(1)' },
  { type: 'status', at, state: 'waiting' },
];

test('open format: a result may come later, and only web addresses become links', () => {
  const parser = feed(new OpenParser({ file: '/x/s.jsonl', subagent: false }), openChat);
  assert.deepEqual(
    parser.events.flatMap((e) => (e.url ? [e.url] : [])),
    ['https://github.com/me/shop/pull/3'],
  );
});

/* All together */
test('every agent is listed, and one that fails does not take the others with it', async (t) => {
  t.mock.method(console, 'error', () => {});
  await mkdir(project, { recursive: true });
  const slug = project.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+/, '');
  const chat = path.join(dir, 'cursor', 'projects', slug, 'agent-transcripts', 'abc');
  const day = path.join(dir, 'codex', 'sessions', '2026', '07', '30');
  const agy = path.join(dir, 'gemini', 'antigravity-cli');
  for (const folder of [chat, day, path.join(dir, 'torre', 'sessions'), agy]) await mkdir(folder, { recursive: true });
  await writeFile(path.join(chat, 'abc.jsonl'), jsonl(cursorChat));
  await writeFile(path.join(day, 'rollout-2026-07-30-c1.jsonl'), jsonl(codexChat));
  await writeFile(path.join(dir, 'torre', 'sessions', 'um.jsonl'), jsonl(openChat));
  // Not a database: this agent has to fail alone.
  await writeFile(path.join(agy, 'conversation_summaries.db'), 'quebrado');
  await writeFile(
    path.join(dir, 'torre', 'settings.json'),
    JSON.stringify({ sessions: ['cursor:abc', 'codex:c1', 'open:um'] }),
  );

  const store = new Store();
  await store.start();
  await store.tick();
  store.stop();
  const byId = new Map(store.state.sessions.map((s) => [s.id, s]));

  const cursor = byId.get('cursor:abc')!;
  assert.deepEqual([cursor.agent.name, cursor.projectName, cursor.cwd], ['Cursor', 'my-shop', project]);
  assert.deepEqual([cursor.agent.open, cursor.agent.send, cursor.resume], ['Abrir a pasta no Cursor', false, null]);

  const codex = byId.get('codex:c1')!;
  assert.deepEqual([codex.title, codex.agent.open, codex.work.stage], ['adiciona o cupom', null, 'testing']);
  assert.equal(codex.resume, `cd '${project}' && codex resume c1`);

  const open = byId.get('open:um')!;
  assert.deepEqual([open.agent.name, open.state, open.work.stage], ['Aider', 'needs_you', 'delivery']);
});

/* Antigravity, as its programs describe the log. */
const step = (type: string, over: object = {}) => ({ type, source: 'MODEL', status: 'DONE', created_at: at, ...over });
const antigravityChat = [
  step('USER_INPUT', {
    source: 'USER_EXPLICIT',
    content: '<USER_REQUEST>\nadiciona o cupom\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\nx\n</ADDITIONAL_METADATA>',
  }),
  step('PLANNER_RESPONSE', {
    content: 'Vou editar.',
    tool_calls: [
      { name: 'write_to_file', args: { TargetFile: JSON.stringify(`${project}/src/cart.ts`) } },
      { name: 'run_command', args: { CommandLine: '"npm test"', Cwd: JSON.stringify(project) } },
      { name: 'run_command', args: { CommandLine: 'npm run lint', Cwd: project } },
    ],
  }),
  step('CODE_ACTION', { content: 'ok' }),
  step('RUN_COMMAND', { content: 'The command exited with code 1\nTests 2 failed' }),
  step('RUN_COMMAND', { content: 'done' }),
  step('PLANNER_RESPONSE', {
    tool_calls: [{ name: 'ask_question', args: { questions: [{ question: 'Publico?', options: ['Sim'] }] } }],
  }),
];

test('Antigravity: the outcome of a command comes in a later step', () => {
  const parser = feed(new AntigravityParser({ file: '/x/brain/c/.system_generated/logs/t.jsonl', subagent: false }), [
    ...antigravityChat,
  ]);
  const work = summarize(parser.events);
  assert.equal(parser.events.find((e) => e.type === 'prompt')?.text, 'adiciona o cupom');
  assert.equal(parser.events.find((e) => e.type === 'edit')?.text, 'Editando cart.ts');
  assert.equal(work.tests.unit?.result, 'failed');
  // Nothing says whether it worked, so it only ran.
  assert.equal(work.tests.lint?.result, 'ran');
  const question = parser.events.find((e) => e.type === 'question')!;
  assert.deepEqual([question.answered, question.options], [false, ['Sim']]);
});

test('Antigravity: a BypassSandbox command stays awaiting manual confirmation until its GENERIC result arrives', () => {
  const parser = feed(new AntigravityParser({ file: '/x/brain/c/.system_generated/logs/t.jsonl', subagent: false }), [
    step('USER_INPUT', { source: 'USER_EXPLICIT', content: '<USER_REQUEST>\nrode os testes\n</USER_REQUEST>' }),
    step('PLANNER_RESPONSE', {
      tool_calls: [
        { name: 'update_focus', args: { focus: '"Rodando"' } },
        { name: 'run_command', args: { BypassSandbox: 'true', CommandLine: '"npm test"', toolSummary: '"Run tests"' } },
      ],
    }),
    step('GENERIC', { content: 'OK' }),
  ]);
  const pending = parser.events.find((e) => e.type === 'question');
  assert.equal(pending?.status, 'permission');
  assert.equal(pending?.answered, false);
  assert.match(pending?.text ?? '', /Run tests/);

  feed(parser, [step('GENERIC', { exit_code: 0, content: 'Command exited with code 0.' })]);
  assert.equal(pending?.answered, true);
});

test('Antigravity: the app and the terminal program are both read, each with its own button', async () => {
  await mkdir(path.join(project, '.git'), { recursive: true });
  for (const [edition, log] of [
    ['antigravity', 'overview.txt'],
    ['antigravity-cli', 'transcript.jsonl'],
  ]) {
    const logs = path.join(dir, 'gemini', edition, 'brain', 'g1', '.system_generated', 'logs');
    await mkdir(logs, { recursive: true });
    await writeFile(path.join(logs, log), jsonl(antigravityChat));
  }
  await rm(path.join(dir, 'gemini', 'antigravity-cli', 'conversation_summaries.db'));

  const { antigravityApp, antigravityCli } = await import('../server/agents/antigravity/index.ts');
  const [app] = await antigravityApp().sessions();
  const [terminal] = await antigravityCli().sessions();
  // The project comes from the files it touched.
  assert.deepEqual([app.id, app.title, app.cwd], ['antigravity:g1', 'adiciona o cupom', project]);
  assert.deepEqual([terminal.id, terminal.projectName], ['agy:g1', 'my-shop']);
  assert.equal(antigravityCli().resumeCommand?.(terminal), `cd '${project}' && agy --conversation g1`);
  assert.ok(antigravityApp().open);
});

test('Antigravity: the list of conversations gives the title and the workspace', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const database = new DatabaseSync(path.join(dir, 'gemini', 'antigravity-cli', 'conversation_summaries.db'));
  database.exec(`create table conversation_summaries (conversation_id text, title text, preview text,
    step_count integer, last_modified_time text, workspace_uris text, parent_conversation_id text)`);
  const insert = database.prepare('insert into conversation_summaries values (?, ?, ?, ?, ?, ?, ?)');
  insert.run('g2', 'Ajusta o checkout', '', 4, at, JSON.stringify([`file://${project}`]), '');
  insert.run('g3', 'Vazia', '', 0, at, JSON.stringify([`file://${project}`]), '');
  database.close();

  const { antigravityCli } = await import('../server/agents/antigravity/index.ts');
  const sessions = await antigravityCli().sessions();
  assert.deepEqual(sessions.map((s) => [s.id, s.title]).sort(), [
    ['agy:g1', 'adiciona o cupom'],
    ['agy:g2', 'Ajusta o checkout'],
  ]);
});
