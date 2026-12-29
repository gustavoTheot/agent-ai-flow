/* Finds every session on this machine: desktop app records plus transcripts created from the terminal. */
import { open } from 'node:fs/promises';
import path from 'node:path';
import { DESKTOP_DIR, PROJECTS_DIR } from '../../paths.ts';
import { oneLine } from '../../text.ts';
import type { AgentStatus, SessionRef } from '../../types.ts';
import { mtimeOf, safeReaddir } from '../shared/files.ts';
import { projectOf } from '../shared/project.ts';
import { type DesktopMeta, readDesktop } from './desktop-record.ts';
import { TranscriptParser } from './parser.ts';

interface Cached<T> {
  mtime: number;
  value: T;
}

export class Catalog {
  private desktopCache = new Map<string, Cached<DesktopMeta | null>>();
  private transcriptCache = new Map<string, Cached<SessionRef | null>>();
  private transcripts = new Map<string, string>();
  sessions = new Map<string, SessionRef>();

  /** Desktop records change often; re-reading them is cheap because only changed files are parsed. */
  async refreshDesktop(): Promise<DesktopMeta[]> {
    const metas: DesktopMeta[] = [];
    for (const file of await desktopRecords()) {
      const meta = await this.desktopMeta(file);
      if (meta) metas.push(meta);
    }
    return metas;
  }

  private async desktopMeta(file: string): Promise<DesktopMeta | null> {
    const mtime = await mtimeOf(file);
    const cached = this.desktopCache.get(file);
    if (cached?.mtime === mtime) return cached.value;
    const value = await readDesktop(file);
    // A half-written file keeps the previous value and is retried on the next tick.
    if (value === undefined) return cached?.value ?? null;
    this.desktopCache.set(file, { mtime, value });
    return value;
  }

  async indexTranscripts(): Promise<void> {
    const found = new Map<string, string>();
    for (const project of await safeReaddir(PROJECTS_DIR)) {
      if (!project.isDirectory()) continue;
      const dir = path.join(PROJECTS_DIR, project.name);
      for (const entry of await safeReaddir(dir)) {
        if (entry.isFile() && entry.name.endsWith('.jsonl'))
          found.set(entry.name.slice(0, -6), path.join(dir, entry.name));
      }
    }
    this.transcripts = found;
  }

  async refresh(): Promise<void> {
    const metas = await this.refreshDesktop();
    if (metas.some((m) => !this.transcripts.has(m.cliSessionId))) await this.indexTranscripts();
    const sessions = new Map<string, SessionRef>();
    const owned = new Set<string>();

    for (const meta of metas) {
      owned.add(meta.cliSessionId);
      for (const id of meta.priorCliSessionIds) owned.add(id);
      sessions.set(meta.id, {
        ...projectOf(meta.originCwd ?? meta.cwd, meta.repoRoot),
        id: meta.id,
        agent: 'claude',
        nativeId: meta.cliSessionId,
        title: meta.title || 'Sem título',
        // The project comes from where it started; commands run where it is now.
        cwd: meta.cwd,
        archived: meta.archived,
        forkedFrom: meta.forkedFrom,
        createdAt: meta.createdAt,
        lastActivityAt: meta.lastActivityAt,
        source: this.transcripts.get(meta.cliSessionId),
        model: meta.model,
        status: statusOf(meta),
      });
    }

    for (const [cliSessionId, file] of this.transcripts) {
      if (owned.has(cliSessionId)) continue;
      const ref = await this.terminalSession(cliSessionId, file);
      if (ref) sessions.set(ref.id, ref);
    }
    this.sessions = sessions;
  }

  private async terminalSession(cliSessionId: string, file: string): Promise<SessionRef | null> {
    const mtime = await mtimeOf(file);
    const cached = this.transcriptCache.get(file);
    // Title and folder do not change once found; only refresh the activity time.
    if (cached?.value) return { ...cached.value, lastActivityAt: mtime };
    if (cached && cached.mtime === mtime) return cached.value;

    const parser = new TranscriptParser();
    let createdAt = 0;
    for (const chunk of await headAndTail(file)) {
      for (const line of chunk) {
        parser.line(line);
        if (!createdAt) createdAt = Date.parse(line.match(/"timestamp":"([^"]+)"/)?.[1] ?? '') || 0;
      }
    }
    const prompt = parser.events.find((e) => e.type === 'prompt');
    const title = parser.customTitle || (prompt && oneLine(prompt.text, 70));
    let value: SessionRef | null = null;
    if (parser.cwd && title) {
      value = {
        ...projectOf(parser.cwd),
        id: terminalId(cliSessionId),
        agent: 'claude',
        nativeId: cliSessionId,
        title,
        archived: false,
        createdAt,
        lastActivityAt: mtime,
        source: file,
      };
    }
    this.transcriptCache.set(file, { mtime, value });
    return value;
  }

  /** Transcript files of a session: its own plus one per subagent. */
  async filesOf(ref: SessionRef): Promise<{ file: string; subagent: boolean }[]> {
    if (!ref.source) return [];
    const files = [{ file: ref.source, subagent: false }];
    const dir = path.join(ref.source.slice(0, -6), 'subagents');
    for (const entry of await safeReaddir(dir)) {
      if (entry.name.endsWith('.jsonl')) files.push({ file: path.join(dir, entry.name), subagent: true });
    }
    return files;
  }
}

/** How a session started in a terminal is identified, having no record in the app. */
export const terminalId = (cliSessionId: string): string => `cli:${cliSessionId}`;

/** What the app tells about a session, in the words every agent shares. */
function statusOf(meta: DesktopMeta): AgentStatus {
  const summary = meta.summary;
  const blocked = summary?.current && summary.category === 'blocked' && meta.turnEndedAt;
  return {
    turnEndedAt: meta.turnEndedAt,
    seenAt: meta.lastFocusedAt,
    error: meta.error,
    blocked: blocked ? { text: summary.needsAction || summary.detail, at: meta.turnEndedAt } : undefined,
  };
}

/** The desktop app keeps one file per session, under an account and an organisation folder. */
async function desktopRecords(): Promise<string[]> {
  const files: string[] = [];
  for (const account of await safeReaddir(DESKTOP_DIR)) {
    for (const org of await safeReaddir(path.join(DESKTOP_DIR, account.name))) {
      const dir = path.join(DESKTOP_DIR, account.name, org.name);
      for (const entry of await safeReaddir(dir)) {
        if (entry.name.startsWith('local_') && entry.name.endsWith('.json')) files.push(path.join(dir, entry.name));
      }
    }
  }
  return files;
}

async function headAndTail(file: string, size = 192 * 1024): Promise<string[][]> {
  const handle = await open(file, 'r');
  try {
    const total = (await handle.stat()).size;
    const read = async (position: number) => {
      const buffer = Buffer.alloc(Math.min(size, total - position));
      await handle.read(buffer, 0, buffer.length, position);
      return buffer.toString('utf8').split('\n');
    };
    const head = await read(0);
    return total > size ? [head, await read(total - size)] : [head];
  } finally {
    await handle.close();
  }
}
