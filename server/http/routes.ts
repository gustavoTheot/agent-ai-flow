/* Everything the browser can ask the Torre to do. Only reached after the checks in app.ts. */
import { type Runs, SEND_MODES } from '../agents/runs.ts';
import type { Store } from '../store.ts';
import type { SendMode } from '../types.ts';
import { HttpError, requiredText, stringList } from './request.ts';

export interface Context {
  store: Store;
  runs: Runs;
  body: Record<string, unknown>;
}

type Handler = (context: Context, id: string) => object | Promise<object>;

const ORDER_LIMIT = 500;
const PROMPT_LIMIT = 20_000;
/** A new session receives its text in the link itself, which has to stay short. */
const LINK_PROMPT_LIMIT = 4_000;
const OK = { ok: true };

function sessionOf({ store }: Context, id: string) {
  const ref = store.sessions.get(id);
  if (!ref) throw new HttpError(404, 'Sessão não encontrada');
  return ref;
}

const saveSelection: Handler = async ({ store, body }) => {
  await store.update((s) => {
    s.projects = stringList(body.projects);
    s.sessions = stringList(body.sessions);
    s.excluded = stringList(body.excluded);
    s.followForks = stringList(body.followForks);
  });
  return OK;
};

const saveOrder: Handler = async ({ store, body }) => {
  await store.update((s) => {
    s.order = [...new Set(stringList(body.order))].slice(0, ORDER_LIMIT);
    s.manual = body.manual === true;
  });
  return OK;
};

const startNewSession: Handler = async ({ store, body }) => {
  const agent = store.agent(typeof body.agent === 'string' ? body.agent : 'claude');
  if (!agent?.newSession) throw new HttpError(400, 'Esse agente não abre sessão nova por aqui');
  const project = [...store.sessions.values()].find((r) => r.projectId === body.projectId);
  if (!project || project.projectId === 'scratch') throw new HttpError(404, 'Projeto não encontrado');
  await agent.newSession(project.projectId, requiredText(body.prompt, LINK_PROMPT_LIMIT, 'Pedido'));
  return OK;
};

const cancelRun: Handler = ({ runs }, id) => ({ ok: runs.cancel(id) });

/** `done` closes or reopens a task by hand; without it the task goes back to automatic. */
const markTask: Handler = async ({ store, body }, id) => {
  await store.update((s) => {
    if (typeof body.done === 'boolean') s.done[id] = body.done;
    else delete s.done[id];
  });
  return OK;
};

const openInApp: Handler = async (context, id) => {
  const ref = sessionOf(context, id);
  const open = context.store.agent(ref.agent)?.open;
  if (!open) throw new HttpError(400, 'Esse agente não abre sessões por aqui');
  await open.run(ref);
  return { ok: true, message: open.done };
};

const dismiss: Handler = async (context, id) => {
  const ref = sessionOf(context, id);
  await context.store.update((s) => {
    s.dismissed[ref.id] = Date.now();
  });
  return OK;
};

const send: Handler = (context, id) => {
  const { store, runs, body } = context;
  const ref = sessionOf(context, id);
  const support = store.agent(ref.agent)?.send;
  if (!support) throw new HttpError(400, 'Esse agente não recebe pedidos em segundo plano');
  const prompt = requiredText(body.prompt, PROMPT_LIMIT, 'Pedido');
  const mode: SendMode = SEND_MODES.includes(body.mode as SendMode) ? (body.mode as SendMode) : 'plan';
  if (runs.busy(ref.id)) throw new HttpError(409, 'Já existe um envio em andamento para essa sessão');
  // Two processes writing the same conversation would corrupt it, so an open session is forked.
  const fork = body.fork === true || store.isRunning(ref);
  const run = runs.start({ send: support, ref, prompt, mode, fork });
  return { ok: true, runId: run.id, forked: fork };
};

const ROUTES: [method: string, path: string, handler: Handler][] = [
  ['PUT', '/api/selection', saveSelection],
  ['PUT', '/api/order', saveOrder],
  ['POST', '/api/new-session', startNewSession],
  ['POST', '/api/runs/:id/cancel', cancelRun],
  ['POST', '/api/tasks/:id/done', markTask],
  ['POST', '/api/sessions/:id/open', openInApp],
  ['POST', '/api/sessions/:id/dismiss', dismiss],
  ['POST', '/api/sessions/:id/send', send],
];

export function handle(method: string, parts: string[], context: Context): object | Promise<object> {
  for (const [wanted, path, handler] of ROUTES) {
    const pattern = path.split('/').filter(Boolean);
    if (wanted !== method || pattern.length !== parts.length) continue;
    if (!pattern.every((piece, i) => piece === ':id' || piece === parts[i])) continue;
    return handler(context, parts[pattern.indexOf(':id')] ?? '');
  }
  if (method === 'POST') throw new HttpError(404, 'Rota não encontrada');
  throw new HttpError(405, 'Método não suportado');
}
