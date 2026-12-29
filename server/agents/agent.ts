/*
 * The contract between the Torre and a coding agent. Everything above this folder only knows these shapes, so
 * supporting another agent means writing one adapter and listing it in registry.ts.
 *
 * An adapter finds the sessions of its agent and turns each conversation into events. Tool calls are reported
 * with the names in shared/tool-events.ts (Bash, Edit, Read, TodoWrite...), and the stages, tests and tasks
 * follow from them, the same way for every agent.
 */
import type { ChecklistItem, Ev, LiveInfo, SendMode, SessionRef } from '../types.ts';

/** What one conversation turned into. */
export interface Conversation {
  events: Ev[];
  checklist: ChecklistItem[];
  checklistAt: number;
  branch: string | null;
  model: string | null;
}

/** Keeps the conversation of one followed session up to date. */
export interface SessionReader {
  /** Reads what is new; true when something changed. */
  update(ref: SessionRef): Promise<boolean>;
  main(): Conversation | null;
  subagents(): Conversation[];
}

/** How to send a request without opening the agent. Only for what was checked against the real program. */
export interface SendSupport {
  /** The program to run; the request goes to its standard input. */
  command(
    ref: SessionRef,
    options: { mode: SendMode; fork: boolean },
  ): { program: string; args: string[]; env?: NodeJS.ProcessEnv };
  /** Reads one line of what the program prints. `sessionId` is the session it writes in, as the Torre names it. */
  read(line: string): { text?: string; failed?: boolean; sessionId?: string };
}

/** A way to get to a session, with the words of its button and of the confirmation. */
export interface OpenSupport {
  button: string;
  done: string;
  run(ref: SessionRef): Promise<void>;
}

export interface Agent {
  /** Short and stable: it is part of the session ids saved in the settings. */
  id: string;
  name: string;
  /** Whether the agent left anything on this machine. */
  installed(): Promise<boolean>;
  /** Every session found, cheap enough to ask every few seconds. */
  sessions(): Promise<SessionRef[]>;
  reader(): SessionReader;
  /** Sessions with a process running now, keyed by session id. */
  running?(sessions: SessionRef[]): Promise<Map<string, LiveInfo>>;

  /* What can be done with a session. Each is optional, and the screen only offers what is here. */
  open?: OpenSupport;
  /** A terminal command that continues the session. */
  resumeCommand?(ref: SessionRef): string;
  newSession?(folder: string, prompt: string): Promise<void>;
  send?: SendSupport;
}
