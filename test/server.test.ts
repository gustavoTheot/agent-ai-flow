/* The API can start Claude, so what matters most here is who is allowed to call it. */
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

const dir = await mkdtemp(path.join(tmpdir(), 'torre-test-'));
const project = path.join(dir, 'repo');
const sessionId = '11111111-2222-3333-4444-555555555555';
const stub = path.join(dir, 'claude');
const opened = path.join(dir, 'opened.txt');

// Paths are read when the modules load, so the environment is set before importing them.
Object.assign(process.env, {
  CLAUDE_CONFIG_DIR: path.join(dir, 'claude-home'),
  TORRE_DESKTOP_DIR: path.join(dir, 'desktop'),
  TORRE_HOME: path.join(dir, 'torre'),
  TORRE_CLAUDE_BIN: stub,
  TORRE_OPEN_BIN: path.join(dir, 'open'),
  TORRE_CURSOR_DIR: path.join(dir, 'cursor'),
  CODEX_HOME: path.join(dir, 'codex'),
  TORRE_GEMINI_DIR: path.join(dir, 'gemini'),
});

await mkdir(project, { recursive: true });
await mkdir(path.join(dir, 'claude-home', 'projects', 'repo'), { recursive: true });
await writeFile(
  path.join(dir, 'claude-home', 'projects', 'repo', `${sessionId}.jsonl`),
  `${JSON.stringify({ type: 'user', uuid: 'u1', cwd: project, timestamp: new Date().toISOString(), origin: { kind: 'human' }, message: { content: 'olá <script>alert(1)</script>' } })}\n`,
);
await writeFile(
  stub,
  `#!/bin/sh\necho "$@" > ${dir}/args.txt\ncat > ${dir}/stdin.txt\necho '{"type":"assistant","message":{"content":[{"type":"text","text":"feito"}]}}'\n`,
);
await writeFile(path.join(dir, 'open'), `#!/bin/sh\necho "$1" >> ${opened}\n`);
await chmod(stub, 0o755);
await chmod(path.join(dir, 'open'), 0o755);

const { Runs } = await import('../server/agents/runs.ts');
const { createApp } = await import('../server/http/app.ts');
const { Store } = await import('../server/store.ts');

const store = new Store();
const runs = new Runs();
let port = 0;
let app: ReturnType<typeof createApp>;

before(async () => {
  await store.start();
  app = createApp(store, runs, { token: 'segredo' });
  await new Promise<void>((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  port = (app.server.address() as { port: number }).port;
});

after(async () => {
  store.stop();
  app.server.close();
  await sleep(100);
  await rm(dir, { recursive: true, force: true });
});

function send(method: string, url: string, options: { headers?: Record<string, string>; body?: unknown } = {}) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method, path: url, headers: options.headers }, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => resolve({ status: res.statusCode!, body }));
    });
    req.on('error', reject);
    req.end(options.body ? JSON.stringify(options.body) : undefined);
  });
}
const auth = { 'x-torre-token': 'segredo' };
const id = encodeURIComponent(`cli:${sessionId}`);

test('rejects other host names, foreign origins and missing tokens', async () => {
  assert.equal((await send('GET', '/api/state', { headers: { host: 'evil.example' } })).status, 403);
  assert.equal((await send('POST', `/api/sessions/${id}/open`)).status, 403);
  assert.equal(
    (await send('POST', `/api/sessions/${id}/open`, { headers: { ...auth, origin: 'https://evil.example' } })).status,
    403,
  );
});

test('does not serve files outside the web folder', async () => {
  for (const url of ['/../server/main.ts', '/%2e%2e/package.json', '/js/..%2f..%2fserver/http.ts']) {
    assert.equal((await send('GET', url)).status, 404, url);
  }
});

test('nothing is read until the person chooses it', async () => {
  assert.equal(JSON.parse((await send('GET', '/api/state')).body).sessions.length, 0);
  await send('PUT', '/api/selection', { headers: auth, body: { sessions: [`cli:${sessionId}`] } });
  const state = JSON.parse((await send('GET', '/api/state')).body);
  assert.equal(state.sessions.length, 1);
  assert.equal(state.configured, true);
});

test('opens the session with the app link', async () => {
  assert.equal((await send('POST', `/api/sessions/${id}/open`, { headers: auth })).status, 200);
  await sleep(200);
  assert.equal((await readFile(opened, 'utf8')).trim(), `claude://resume?session=${sessionId}`);
});

test('sends in the background in plan mode, with the prompt on stdin', async () => {
  const prompt = '--dangerously-skip-permissions';
  const response = await send('POST', `/api/sessions/${id}/send`, {
    headers: auth,
    body: { prompt, mode: 'bypassPermissions' },
  });
  assert.equal(response.status, 200);
  for (let i = 0; i < 40 && runs.list()[0].status === 'running'; i++) await sleep(50);
  assert.equal(runs.list()[0].status, 'done');
  assert.match(runs.list()[0].output, /feito/);
  const args = await readFile(path.join(dir, 'args.txt'), 'utf8');
  assert.match(args, /--permission-mode plan --permission-prompts none/);
  assert.doesNotMatch(args, /dangerously|bypass|fork-session/);
  assert.equal(await readFile(path.join(dir, 'stdin.txt'), 'utf8'), prompt);
});

test('keeps the order chosen for the cards', async () => {
  const put = (order: unknown, headers: Record<string, string> = auth) =>
    send('PUT', '/api/order', { headers, body: { order, manual: true } });
  assert.equal((await put(['b'], {})).status, 403);
  assert.equal((await put(['b', 'a', 'b', 7])).status, 200);
  const state = JSON.parse((await send('GET', '/api/state')).body);
  assert.deepEqual([state.order, state.manual], [['b', 'a'], true]);
  assert.deepEqual(JSON.parse(await readFile(path.join(process.env.TORRE_HOME!, 'settings.json'), 'utf8')).order, [
    'b',
    'a',
  ]);
});

test('an agent is only asked for what it can do', async () => {
  const newSession = { headers: auth, body: { agent: 'codex', projectId: project, prompt: 'oi' } };
  assert.equal((await send('POST', '/api/new-session', newSession)).status, 400);
});
