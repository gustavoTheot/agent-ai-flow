/* Small filesystem helpers that treat missing or half-written files gracefully. */
import type { Dirent } from 'node:fs';
import { access, open, readdir, stat } from 'node:fs/promises';

export async function exists(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

export async function mtimeOf(file: string): Promise<number> {
  try {
    return Math.round((await stat(file)).mtimeMs);
  } catch {
    return 0;
  }
}

export async function safeReaddir(dir: string): Promise<Dirent[]> {
  try {
    return await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

/** Reads complete non-empty lines from the start or end of a file, capped at `bytes`. */
export async function linesAt(file: string, where: 'start' | 'end', bytes = 64 * 1024): Promise<string[]> {
  let handle: Awaited<ReturnType<typeof open>> | null = null;
  try {
    handle = await open(file, 'r');
    const total = (await handle.stat()).size;
    if (total === 0) return [];
    const length = Math.min(bytes, total);
    const position = where === 'end' ? total - length : 0;
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buffer, 0, length, position);
    const text = buffer.toString('utf8', 0, bytesRead);
    const lines = text.split('\n');
    if (where === 'start' && total > bytesRead) lines.pop();
    if (where === 'end' && position > 0) lines.shift();
    return lines.map((line) => line.replace(/\r$/, '')).filter(Boolean);
  } catch {
    return [];
  } finally {
    await handle?.close();
  }
}
