/* OpenAI Codex: rollout files under <codex home>/sessions/<year>/<month>/<day>. */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { CODEX_DIR } from '../../paths.ts';
import { oneLine } from '../../text.ts';
import type { LiveInfo, SessionRef } from '../../types.ts';
import type { Agent } from '../agent.ts';
import { exists, linesAt, mtimeOf, safeReaddir } from '../shared/files.ts';
import type { Json } from '../shared/json.ts';
import { jsonlReader } from '../shared/jsonl-reader.ts';
import { quoted } from '../shared/launch.ts';
import { projectOf } from '../shared/project.ts';
import { CodexParser } from './parser.ts';

const STILL_WRITING_MS = 2 * 60_000;
const TURN_OVER = /"type"\s*:\s*"(task_complete|turn_aborted)"/;

export function codexAgent(): Agent {
  const found = new Map<string, SessionRef>();
  /** Files that are not sessions of the person, and when they were last looked at. */
  const others = new Map<string, number>();

  async function session(file: string, names: Map<string, string>): Promise<SessionRef | null> {
    const mtime = await mtimeOf(file);
    const known = found.get(file);
    if (known) return { ...known, title: names.get(known.nativeId) ?? known.title, lastActivityAt: mtime };
    if (others.get(file) === mtime) return null;
    const skip = () => {
      others.set(file, mtime);
      return null;
    };

    const parser = new CodexParser({ file, subagent: false });
    let meta: Json | null = null;
    for (const line of await linesAt(file, 'start', 256 * 1024)) {
      parser.line(line);
      if (!meta && line.includes('"session_meta"')) meta = parseLine(line).payload ?? null;
    }
    // Sessions that Codex opened for its own subagents are not requests of the person.
    if (!meta?.id || !meta.cwd || typeof meta.source === 'object') return skip();
    const prompt = parser.events.find((e) => e.type === 'prompt');
    const title = names.get(meta.id) ?? (prompt && oneLine(prompt.text, 70));
    if (!title) return skip();
    const ref: SessionRef = {
      ...projectOf(meta.cwd),
      id: `codex:${meta.id}`,
      agent: 'codex',
      nativeId: meta.id,
      title,
      archived: false,
      forkedFrom: meta.forked_from_id ? `codex:${meta.forked_from_id}` : undefined,
      createdAt: Date.parse(meta.timestamp ?? '') || mtime,
      lastActivityAt: mtime,
      source: file,
    };
    found.set(file, ref);
    return ref;
  }

  return {
    id: 'codex',
    name: 'Codex',

    installed: () => exists(path.join(CODEX_DIR, 'sessions')),

    async sessions() {
      const names = await threadNames();
      const sessions: SessionRef[] = [];
      for (const file of await rollouts(path.join(CODEX_DIR, 'sessions'))) {
        const ref = await session(file, names);
        if (ref) sessions.push(ref);
      }
      return sessions;
    },

    reader: () =>
      jsonlReader(
        async (ref) => (ref.source ? [{ file: ref.source, subagent: false }] : []),
        ({ file, subagent }) => new CodexParser({ file, subagent }),
      ),

    async running(sessions) {
      const live = new Map<string, LiveInfo>();
      for (const ref of sessions) {
        if (!ref.source || Date.now() - ref.lastActivityAt > STILL_WRITING_MS) continue;
        const last = (await linesAt(ref.source, 'end')).at(-1);
        if (last && !TURN_OVER.test(last)) {
          live.set(ref.id, { running: true, status: 'busy', statusAt: ref.lastActivityAt });
        }
      }
      return live;
    },

    resumeCommand: (ref) => `cd ${quoted(ref.cwd)} && codex resume ${ref.nativeId}`,
  };
}

function parseLine(line: string): Json {
  try {
    return JSON.parse(line);
  } catch {
    return {};
  }
}

/** The names the person gave to conversations, the latest one winning. */
async function threadNames(): Promise<Map<string, string>> {
  const text = await readFile(path.join(CODEX_DIR, 'session_index.jsonl'), 'utf8').catch(() => '');
  const entries = text.split('\n').filter(Boolean).map(parseLine);
  return new Map(entries.flatMap((e) => (e.id && e.thread_name ? [[e.id, e.thread_name] as const] : [])));
}

/** sessions/<year>/<month>/<day>/rollout-*.jsonl */
async function rollouts(dir: string, depth = 0): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await safeReaddir(dir)) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory() && depth < 3) files.push(...(await rollouts(full, depth + 1)));
    else if (entry.name.startsWith('rollout-') && entry.name.endsWith('.jsonl')) files.push(full);
  }
  return files;
}
