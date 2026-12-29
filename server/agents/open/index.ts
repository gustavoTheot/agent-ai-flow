/* Sessions any agent can report: one JSONL file each in the Torre's folder, in the format of docs/AGENTES.md. */
import path from 'node:path';
import { OPEN_DIR } from '../../paths.ts';
import { oneLine } from '../../text.ts';
import type { LiveInfo, SessionRef } from '../../types.ts';
import type { Agent } from '../agent.ts';
import { exists, linesAt, mtimeOf, safeReaddir } from '../shared/files.ts';
import type { Json } from '../shared/json.ts';
import { jsonlReader } from '../shared/jsonl-reader.ts';
import { projectOf } from '../shared/project.ts';
import { OpenParser } from './parser.ts';

/** A session that stopped writing is no longer taken as running, whatever it last said. */
const GIVE_UP_MS = 30 * 60_000;
const LIVE: Record<string, string> = { working: 'busy', waiting: 'waiting' };

export function openAgent(): Agent {
  const found = new Map<string, { mtime: number; ref: SessionRef | null }>();

  async function session(file: string): Promise<SessionRef | null> {
    const mtime = await mtimeOf(file);
    const cached = found.get(file);
    if (cached?.mtime === mtime) return cached.ref;

    const records = (await linesAt(file, 'start', 256 * 1024)).map(parseLine);
    // Later headers can rename the session.
    const header: Json = Object.assign({}, ...records.filter((r) => r.type === 'session'));
    const prompt = records.find((r) => r.type === 'prompt')?.text;
    const title = header.title ?? prompt;
    const name = path.basename(file, '.jsonl');
    const ref: SessionRef | null =
      typeof header.cwd === 'string' && title
        ? {
            ...projectOf(header.cwd),
            id: `open:${name}`,
            agent: 'open',
            agentName: oneLine(String(header.agent ?? 'Outro agente'), 30),
            nativeId: name,
            title: oneLine(String(title), 70),
            archived: header.archived === true,
            createdAt: Date.parse(records.find((r) => r.at)?.at ?? '') || mtime,
            lastActivityAt: mtime,
            source: file,
          }
        : null;
    found.set(file, { mtime, ref });
    return ref;
  }

  return {
    id: 'open',
    name: 'Formato aberto',

    installed: () => exists(OPEN_DIR),

    async sessions() {
      const sessions: SessionRef[] = [];
      for (const entry of await safeReaddir(OPEN_DIR)) {
        if (!entry.name.endsWith('.jsonl')) continue;
        const ref = await session(path.join(OPEN_DIR, entry.name));
        if (ref) sessions.push(ref);
      }
      return sessions;
    },

    reader: () =>
      jsonlReader(
        async (ref) => (ref.source ? [{ file: ref.source, subagent: false }] : []),
        ({ file, subagent }) => new OpenParser({ file, subagent }),
      ),

    async running(sessions) {
      const live = new Map<string, LiveInfo>();
      for (const ref of sessions) {
        if (!ref.source || Date.now() - ref.lastActivityAt > GIVE_UP_MS) continue;
        const lines = await linesAt(ref.source, 'end');
        const status = lines.map(parseLine).findLast((r) => r.type === 'status');
        const state = LIVE[status?.state ?? ''];
        if (state) live.set(ref.id, { running: true, status: state, statusAt: Date.parse(status?.at ?? '') || 0 });
      }
      return live;
    },
  };
}

function parseLine(line: string): Json {
  try {
    return JSON.parse(line);
  } catch {
    return {};
  }
}
