/* Shell quoting and opening links or folders in external applications. */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

const APP_NAMES: Record<string, string> = {
  cursor: 'Cursor',
  antigravity: 'Antigravity',
};

/** Single-quoted POSIX shell string. */
export const quoted = (value: string): string => `'${value.replaceAll("'", "'\\''")}'`;

export async function openLink(url: string): Promise<void> {
  if (process.env.TORRE_OPEN_BIN) {
    await run(process.env.TORRE_OPEN_BIN, [url]);
    return;
  }
  if (process.platform === 'darwin') await run('open', [url]);
  else if (process.platform === 'win32') await run('cmd', ['/c', 'start', '', url]);
  else await run('xdg-open', [url]);
}

export async function openFolder(app: string, folder: string): Promise<void> {
  try {
    await run(app, [folder]);
    return;
  } catch {
    if (process.platform !== 'darwin') throw new Error(`Não foi possível abrir ${app}`);
  }
  await run('open', ['-a', APP_NAMES[app] ?? app, folder]);
}
