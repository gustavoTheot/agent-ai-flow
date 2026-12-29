/*
 * Google Antigravity: the app and the terminal program (agy). Each keeps a folder per conversation with a log in
 * it, <data>/brain/<id>/.system_generated/logs/, which the app calls overview.txt and agy transcript.jsonl.
 */
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ANTIGRAVITY_APP_DIR, ANTIGRAVITY_CLI_DIR } from '../../paths.ts';
import { oneLine } from '../../text.ts';
import type { LiveInfo, SessionRef } from '../../types.ts';
import type { Agent } from '../agent.ts';
import { exists, linesAt, mtimeOf, safeReaddir } from '../shared/files.ts';
import type { Json } from '../shared/json.ts';
import { jsonlReader } from '../shared/jsonl-reader.ts';
import { openFolder, quoted } from '../shared/launch.ts';
import { projectOf } from '../shared/project.ts';
import { folderFrom } from './folder.ts';
import { AntigravityParser, isRequest, requestOf } from './parser.ts';

const LOGS = ['transcript.jsonl', 'overview.txt'];
const STILL_WRITING_MS = 2 * 60_000;

/** What differs between the app and the terminal program. */
interface Edition {
  id: string;
  name: string;
  prefix: string;
  dir: string;
}

/** What the program's own list of conversations says about one of them. */
interface Summary {
  title: string;
  folder: string | null;
  at: number;
  child: boolean;
}

export const antigravityApp = (): Agent => ({
  ...adapter({ id: 'antigravity', name: 'Antigravity', prefix: 'antigravity', dir: ANTIGRAVITY_APP_DIR }),
  open: {
    button: 'Abrir a pasta no Antigravity',
    done: 'Abrindo a pasta no Antigravity',
    run: (ref) => openFolder('antigravity', ref.cwd),
  },
});

export const antigravityCli = (): Agent => ({
  ...adapter({ id: 'agy', name: 'Antigravity CLI', prefix: 'agy', dir: ANTIGRAVITY_CLI_DIR }),
  resumeCommand: (ref) => `cd ${quoted(ref.cwd)} && agy --conversation ${ref.nativeId}`,
});

function adapter(edition: Edition): Agent {
  const database = path.join(edition.dir, 'conversation_summaries.db');
  const brain = path.join(edition.dir, 'brain');
  const found = new Map<string, { mtime: number; ref: SessionRef | null }>();
  let listed: { mtime: number; summaries: Map<string, Summary> } = { mtime: -1, summaries: new Map() };

  async function summaries(): Promise<Map<string, Summary>> {
    if (!(await exists(database))) return new Map();
    // Recent writes sit in the journal beside the database until it is merged.
    const mtime = Math.max(await mtimeOf(database), await mtimeOf(`${database}-wal`));
    if (mtime !== listed.mtime) listed = { mtime, summaries: await readSummaries(database) };
    return listed.summaries;
  }

  async function session(id: string, log: string | null, summary: Summary | undefined): Promise<SessionRef | null> {
    const mtime = log ? await mtimeOf(log) : (summary?.at ?? 0);
    const cached = found.get(id);
    if (cached && cached.mtime === mtime) return cached.ref;

    const steps = log ? (await linesAt(log, 'start', 256 * 1024)).map(parseLine) : [];
    const first = steps.find(isRequest);
    const title = summary?.title || (first ? requestOf(String(first.content ?? '')) : '');
    let ref: SessionRef | null = null;
    if (title && !summary?.child) {
      const folder = summary?.folder ?? (await folderFrom(steps, edition.dir));
      // A conversation that touched no file has no project.
      const project = folder
        ? projectOf(folder)
        : { cwd: os.homedir(), projectId: 'scratch', projectName: 'Rascunhos' };
      ref = {
        ...project,
        id: `${edition.prefix}:${id}`,
        agent: edition.id,
        nativeId: id,
        title: oneLine(title, 70),
        archived: false,
        createdAt: Date.parse(steps[0]?.created_at ?? '') || mtime,
        lastActivityAt: mtime,
        source: log ?? undefined,
      };
    }
    found.set(id, { mtime, ref });
    return ref;
  }

  async function logOf(id: string): Promise<string | null> {
    for (const name of LOGS) {
      const file = path.join(brain, id, '.system_generated', 'logs', name);
      if (await exists(file)) return file;
    }
    return null;
  }

  return {
    id: edition.id,
    name: edition.name,

    installed: async () => (await exists(brain)) || exists(database),

    async sessions() {
      const known = await summaries();
      const ids = new Set([...(await safeReaddir(brain)).map((e) => e.name), ...known.keys()]);
      const sessions: SessionRef[] = [];
      for (const id of ids) {
        const ref = await session(id, await logOf(id), known.get(id));
        if (ref) sessions.push(ref);
      }
      return sessions;
    },

    reader: () =>
      jsonlReader(
        async (ref) => (ref.source ? [{ file: ref.source, subagent: false }] : []),
        ({ file, subagent }) => new AntigravityParser({ file, subagent }),
      ),

    async running(sessions) {
      const live = new Map<string, LiveInfo>();
      for (const ref of sessions) {
        if (!ref.source || Date.now() - ref.lastActivityAt > STILL_WRITING_MS) continue;
        const last = parseLine((await linesAt(ref.source, 'end')).at(-1) ?? '');
        // A reply that calls no tool is the end of a turn.
        const over = last.type === 'PLANNER_RESPONSE' && !last.tool_calls?.length;
        if (over) continue;
        const waiting =
          /WAIT|PENDING_APPROVAL|NEEDS_CONFIRM/i.test(String(last.status ?? '')) ||
          (last.type === 'ASK_QUESTION' && last.status !== 'DONE' && last.status !== 'ERROR');
        live.set(ref.id, { running: true, status: waiting ? 'waiting' : 'busy', statusAt: ref.lastActivityAt });
      }
      return live;
    },
  };
}

async function readSummaries(file: string): Promise<Map<string, Summary>> {
  const { DatabaseSync } = await import('node:sqlite');
  const database = new DatabaseSync(file, { readOnly: true });
  try {
    const rows = database.prepare('select * from conversation_summaries').all() as Json[];
    return new Map(
      rows
        // An empty conversation has nothing to follow.
        .filter((row) => row.step_count)
        .map((row) => [
          String(row.conversation_id),
          {
            title: row.title || row.preview || '',
            folder: folderOf(row.workspace_uris),
            at: Date.parse(row.last_modified_time) || 0,
            child: !!row.parent_conversation_id,
          },
        ]),
    );
  } finally {
    database.close();
  }
}

/** A JSON list of file: addresses; the first one is the project. */
function folderOf(uris: unknown): string | null {
  try {
    return fileURLToPath(JSON.parse(String(uris))[0]);
  } catch {
    return null;
  }
}

function parseLine(line: string): Json {
  try {
    return JSON.parse(line);
  } catch {
    return {};
  }
}
