/* The reader for agents that append one JSON record per line to a file: only new bytes are read. */
import type { SessionRef } from '../../types.ts';
import type { Conversation, SessionReader } from '../agent.ts';
import { JsonlTail } from './tail.ts';

export interface LineParser extends Conversation {
  line(raw: string): void;
}

export interface ConversationFile {
  file: string;
  subagent: boolean;
}

interface FileState {
  tail: JsonlTail;
  parser: LineParser;
  subagent: boolean;
}

/** `filesOf` lists the files of a session now; after a rewind the agent may move to another one. */
export function jsonlReader(
  filesOf: (ref: SessionRef) => Promise<ConversationFile[]>,
  createParser: (file: ConversationFile) => LineParser,
): SessionReader {
  const files = new Map<string, FileState>();
  const newFile = (entry: ConversationFile): FileState => ({
    tail: new JsonlTail(entry.file),
    parser: createParser(entry),
    subagent: entry.subagent,
  });
  const readInto = ({ tail, parser }: FileState) => tail.read((line) => parser.line(line));

  return {
    async update(ref) {
      let changed = false;
      const listed = await filesOf(ref);
      for (const entry of listed) {
        let state = files.get(entry.file) ?? newFile(entry);
        let outcome = await readInto(state);
        // The file was rewritten, so it is read again from the start.
        if (outcome === 'reset') {
          state = newFile(entry);
          outcome = await readInto(state);
        }
        files.set(entry.file, state);
        if (outcome !== 'same') changed = true;
      }
      if (!listed.length) return changed;
      const current = new Set(listed.map((e) => e.file));
      for (const file of files.keys()) {
        if (!current.has(file)) {
          files.delete(file);
          changed = true;
        }
      }
      return changed;
    },
    main: () => [...files.values()].find((f) => !f.subagent)?.parser ?? null,
    subagents: () => [...files.values()].filter((f) => f.subagent).map((f) => f.parser),
  };
}
