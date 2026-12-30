/* The files of the interface, served only from web/. */
import { readFile } from 'node:fs/promises';
import type { ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HttpError, SECURITY_HEADERS } from './request.ts';

const WEB_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'web');
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};
const notFound = () => new HttpError(404, 'Não encontrado');

export async function serveStatic(res: ServerResponse, pathname: string, token: string): Promise<void> {
  const relative = pathname === '/' ? 'index.html' : pathname.slice(1);
  const file = path.resolve(WEB_DIR, relative);
  const type = MIME[path.extname(file)];
  if (!file.startsWith(WEB_DIR + path.sep) || !type) throw notFound();
  let content = await readFile(file, 'utf8').catch(() => {
    throw notFound();
  });
  if (relative === 'index.html' || relative === 'mini.html') content = content.replace('__TORRE_TOKEN__', token);
  res.writeHead(200, { ...SECURITY_HEADERS, 'content-type': type });
  res.end(content);
}
