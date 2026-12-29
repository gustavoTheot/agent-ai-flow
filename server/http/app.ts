/* The HTTP server: who may talk to it, and where each request goes. */
import { randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { Runs } from '../agents/runs.ts';
import type { Store } from '../store.ts';
import { createFeed } from './feed.ts';
import { HttpError, json, readBody } from './request.ts';
import { handle } from './routes.ts';
import { catalogView, snapshot } from './snapshot.ts';
import { serveStatic } from './static.ts';

export function createApp(store: Store, runs: Runs, options: { token?: string } = {}) {
  const token = options.token ?? randomBytes(24).toString('hex');
  const feed = createFeed(() => snapshot(store, runs));
  store.on('change', feed.broadcast);
  runs.on('change', feed.broadcast);

  function read(req: IncomingMessage, res: ServerResponse, pathname: string, parts: string[]) {
    if (pathname === '/api/events') return feed.add(req, res);
    if (pathname === '/api/state') return json(res, snapshot(store, runs));
    if (pathname === '/api/catalog') return json(res, catalogView(store));
    if (parts[0] === 'api' && parts[1] === 'sessions' && parts[3] === 'history') {
      return json(res, { items: store.history(parts[2]) });
    }
    return serveStatic(res, pathname, token);
  }

  async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const { port } = server.address() as { port: number };
    const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    // Rejects requests that reached this server through another domain name (DNS rebinding).
    if (!hosts.includes(req.headers.host ?? '')) throw new HttpError(403, 'Host não permitido');

    const { pathname } = new URL(req.url ?? '/', `http://${req.headers.host}`);
    const parts = pathname.split('/').filter(Boolean).map(decodeURIComponent);
    if (req.method === 'GET') return read(req, res, pathname, parts);

    const { origin } = req.headers;
    if (origin && !hosts.some((h) => origin === `http://${h}`)) throw new HttpError(403, 'Origem não permitida');
    if (req.headers['x-torre-token'] !== token) throw new HttpError(403, 'Token inválido: recarregue a página');
    const body = await readBody(req);
    json(res, await handle(req.method ?? '', parts, { store, runs, body }));
  }

  const server = createServer((req, res) => {
    route(req, res).catch((error) => {
      const status = error instanceof HttpError ? error.status : 500;
      if (status === 500) console.error(error);
      if (!res.headersSent) json(res, { error: status === 500 ? 'Erro interno' : error.message }, status);
      else res.end();
    });
  });
  server.on('close', feed.close);

  return { server, token };
}
