/* Cursor: the conversations of its agent, kept under ~/.cursor/projects/<project>/agent-transcripts. */
import { statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { CURSOR_DIR } from '../../paths.ts';
import { oneLine } from '../../text.ts';
import type { LiveInfo, SessionRef } from '../../types.ts';
import type { Agent } from '../agent.ts';
import { exists, linesAt, mtimeOf, safeReaddir } from '../shared/files.ts';
import { jsonlReader } from '../shared/jsonl-reader.ts';
import { openFolder } from '../shared/launch.ts';
import { projectOf } from '../shared/project.ts';
import { folderOf } from './folders.ts';
import { CursorParser, requestOf, stampOf } from './parser.ts';

/** Cursor does not say whether a chat is running: it is, while it keeps writing and no turn has ended. */
const STILL_WRITING_MS = 2 * 60_000;

export function cursorAgent(): Agent {
  const found = new Map<string, SessionRef>();
  /** Files with no request yet, and when they were last looked at. */
  const empty = new Map<string, number>();
  const folders = new Map<string, string>();

  async function session(file: string, id: string, slug: string): Promise<SessionRef | null> {
    const mtime = await mtimeOf(file);
    const known = found.get(file);
    if (known) return { ...known, lastActivityAt: mtime };
    if (empty.get(file) === mtime) return null;

    let text = '';
    for (const line of await linesAt(file, 'start')) {
      text = userText(line);
      if (requestOf(text)) break;
    }
    const request = requestOf(text);
    if (!request) {
      empty.set(file, mtime);
      return null;
    }
    const cwd = folders.get(slug) ?? (await folderOf(slug, () => readFile(file, 'utf8')));
    folders.set(slug, cwd);
    const ref: SessionRef = {
      ...projectOf(cwd),
      id: `cursor:${id}`,
      agent: 'cursor',
      nativeId: id,
      title: oneLine(request, 70),
      archived: false,
      createdAt: stampOf(text) || mtime,
      lastActivityAt: mtime,
      source: file,
    };
    found.set(file, ref);
    return ref;
  }

  return {
    id: 'cursor',
    name: 'Cursor',

    installed: () => exists(path.join(CURSOR_DIR, 'projects')),

    async sessions() {
      const sessions: SessionRef[] = [];
      const projects = path.join(CURSOR_DIR, 'projects');
      for (const project of await safeReaddir(projects)) {
        const transcripts = path.join(projects, project.name, 'agent-transcripts');
        for (const chat of await safeReaddir(transcripts)) {
          const file = path.join(transcripts, chat.name, `${chat.name}.jsonl`);
          if (!(await exists(file))) continue;
          const ref = await session(file, chat.name, project.name);
          if (ref) sessions.push(ref);
        }
      }
      return sessions;
    },

    reader: () =>
      jsonlReader(
        async (ref) => {
          if (!ref.source) return [];
          const dir = path.join(path.dirname(ref.source), 'subagents');
          const subagents = (await safeReaddir(dir)).filter((e) => e.name.endsWith('.jsonl'));
          return [
            { file: ref.source, subagent: false },
            ...subagents.map((e) => ({ file: path.join(dir, e.name), subagent: true })),
          ];
        },
        ({ file, subagent }) => new CursorParser({ file, subagent, startedAt: createdAt(file) }),
      ),

    async running(sessions) {
      const live = new Map<string, LiveInfo>();
      for (const ref of sessions) {
        if (!ref.source || Date.now() - ref.lastActivityAt > STILL_WRITING_MS) continue;
        const last = (await linesAt(ref.source, 'end')).at(-1);
        if (last && !last.includes('"turn_ended"')) {
          live.set(ref.id, { running: true, status: 'busy', statusAt: ref.lastActivityAt });
        }
      }
      return live;
    },

    open: {
      button: 'Abrir a pasta no Cursor',
      done: 'Abrindo a pasta no Cursor',
      run: (ref) => openFolder('cursor', ref.cwd),
    },
  };
}

function userText(line: string): string {
  try {
    const record = JSON.parse(line);
    if (record.role !== 'user') return '';
    return record.message.content.map((b: { text?: string }) => b.text ?? '').join('\n');
  } catch {
    return '';
  }
}

/** Where the clock starts for what comes before the first dated request, as in a subagent. */
function createdAt(file: string): number {
  try {
    const { birthtimeMs, mtimeMs } = statSync(file);
    return Math.round(birthtimeMs || mtimeMs);
  } catch {
    return 0;
  }
}
