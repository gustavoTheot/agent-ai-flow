/* Server-sent events: every open page receives the new state when something changes. */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { SECURITY_HEADERS } from './request.ts';

/** Changes that arrive together are sent once. */
const GATHER_MS = 200;
const HEARTBEAT_MS = 25_000;

export function createFeed(current: () => unknown) {
  const clients = new Set<ServerResponse>();
  const message = () => `data: ${JSON.stringify(current())}\n\n`;
  const send = (data: string) => {
    for (const client of clients) client.write(data);
  };
  const heartbeat = setInterval(() => send(': ping\n\n'), HEARTBEAT_MS);
  heartbeat.unref();
  let scheduled = false;

  return {
    add(req: IncomingMessage, res: ServerResponse) {
      res.writeHead(200, { ...SECURITY_HEADERS, 'content-type': 'text/event-stream', connection: 'keep-alive' });
      res.write(message());
      clients.add(res);
      req.on('close', () => clients.delete(res));
    },
    broadcast() {
      if (scheduled) return;
      scheduled = true;
      setTimeout(() => {
        scheduled = false;
        send(message());
      }, GATHER_MS);
    },
    close() {
      clearInterval(heartbeat);
      for (const client of clients) client.end();
    },
  };
}
