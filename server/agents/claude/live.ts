/* Which sessions have a process running right now. */
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { REGISTRY_DIR } from '../../paths.ts';
import type { LiveInfo } from '../../types.ts';
import { safeReaddir } from '../shared/files.ts';

/** Sessions with a live process, keyed by CLI session id. */
export async function readLive(): Promise<Map<string, LiveInfo>> {
  const live = new Map<string, LiveInfo>();
  for (const entry of await safeReaddir(REGISTRY_DIR)) {
    if (!entry.name.endsWith('.json')) continue;
    try {
      const d = JSON.parse(await readFile(path.join(REGISTRY_DIR, entry.name), 'utf8'));
      if (!d.sessionId || !isAlive(d.pid, d.procStart)) continue;
      live.set(d.sessionId, { running: true, status: d.status ?? 'idle', statusAt: d.statusUpdatedAt ?? 0 });
    } catch {
      /* file being rewritten */
    }
  }
  return live;
}

function isAlive(pid: number, procStart?: number): boolean {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EPERM') return false;
  }
  if (process.platform !== 'linux' || !procStart) return true;
  // Guards against a stale record whose pid was reused by another program.
  try {
    const text = readFileSync(`/proc/${pid}/stat`, 'utf8');
    return text.slice(text.lastIndexOf(')') + 2).split(' ')[19] === String(procStart);
  } catch {
    return true;
  }
}
