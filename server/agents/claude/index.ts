/* Claude Code, from the desktop app and from the terminal. */
import { CLAUDE_DIR, DESKTOP_DIR } from '../../paths.ts';
import type { Agent } from '../agent.ts';
import { exists } from '../shared/files.ts';
import { jsonlReader } from '../shared/jsonl-reader.ts';
import { openLink, quoted } from '../shared/launch.ts';
import { Catalog } from './catalog.ts';
import { newSessionLink, resumeLink } from './links.ts';
import { readLive } from './live.ts';
import { TranscriptParser } from './parser.ts';
import { claudeSend } from './send.ts';

/** Listing every transcript is slower than reading the app records, so it happens less often. */
const INDEX_EVERY = 6;

export function claudeAgent(): Agent {
  const catalog = new Catalog();
  let calls = 0;
  return {
    id: 'claude',
    name: 'Claude Code',

    installed: async () => (await exists(CLAUDE_DIR)) || exists(DESKTOP_DIR),

    async sessions() {
      if (calls++ % INDEX_EVERY === 0) await catalog.indexTranscripts();
      await catalog.refresh();
      return [...catalog.sessions.values()];
    },

    reader: () =>
      jsonlReader(
        (ref) => catalog.filesOf(ref),
        ({ subagent }) => new TranscriptParser({ subagent }),
      ),

    async running(sessions) {
      const live = await readLive();
      return new Map(
        sessions.flatMap((ref) => {
          const info = live.get(ref.nativeId);
          return info ? [[ref.id, info] as const] : [];
        }),
      );
    },

    open: {
      button: 'Abrir no Claude',
      done: 'Abrindo no app do Claude',
      run: (ref) => openLink(resumeLink(ref.nativeId)),
    },
    resumeCommand: (ref) => `cd ${quoted(ref.cwd)} && claude --resume ${ref.nativeId}`,
    newSession: (folder, prompt) => openLink(newSessionLink(folder, prompt)),
    send: claudeSend,
  };
}
