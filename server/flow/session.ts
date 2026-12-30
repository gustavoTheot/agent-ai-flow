/* What one session shows on its card: its state, what it asks and what it last did. */
import type { Conversation } from '../agents/agent.ts';
import type { Settings } from '../config.ts';
import { oneLine } from '../text.ts';
import type { AgentInfo, Attention, Ev, LiveInfo, SessionRef, SessionState, SessionView } from '../types.ts';
import { summarize } from './summary.ts';

export interface LoadedSession {
  ref: SessionRef;
  agent: AgentInfo;
  resume: string | null;
  main: Conversation | null;
  subagents: Conversation[];
}

/** The work of a session: every task it touched and the one it is on. */
export interface SessionWork {
  taskIds: string[];
  currentTaskId: string | null;
  events: Ev[];
}

/** Events that say nothing about what is being done right now. */
const NOT_ACTIONS = new Set(['prompt', 'reply', 'wrapup', 'jira_seen']);

export function sessionView(
  { ref, agent, resume, main }: LoadedSession,
  events: Ev[],
  live: LiveInfo | undefined,
  settings: Settings,
  work: SessionWork,
): SessionView {
  const own = events.filter((e) => !e.subagent);
  const lastPrompt = own.findLast((e) => e.type === 'prompt');
  const lastReply = own.findLast((e) => e.type === 'reply');
  const wrapup = own.findLast((e) => e.type === 'wrapup');
  const promptAt = lastPrompt?.at ?? 0;
  const busy = !!live && live.status === 'busy';
  const attention = attentionOf(ref, own, promptAt, live);
  const dismissedAt = settings.dismissed[ref.id] ?? 0;
  const pending = attention && attention.at > dismissedAt ? attention : null;

  const turnEnd = ref.status?.turnEndedAt ?? lastReply?.at ?? 0;
  const seenAt = Math.max(ref.status?.seenAt ?? 0, dismissedAt);

  let state: SessionState = 'idle';
  if (pending) state = pending.kind === 'error' ? 'error' : 'needs_you';
  else if (busy) state = 'working';
  else if (turnEnd > seenAt && turnEnd >= promptAt) state = 'unseen';

  const action = events.findLast((e) => !NOT_ACTIONS.has(e.type));

  return {
    id: ref.id,
    agent,
    resume,
    title: ref.title,
    projectId: ref.projectId,
    projectName: ref.projectName,
    cwd: ref.cwd,
    branch: main?.branch ?? null,
    model: ref.model ?? main?.model ?? null,
    forkedFrom: ref.forkedFrom ?? null,
    running: !!live,
    state,
    attention: pending,
    activity: busy && action && action.at >= promptAt ? action.text : null,
    lastPrompt: lastPrompt?.text ?? null,
    lastPromptAt: promptAt,
    lastReply: lastReply && lastReply.at >= promptAt ? lastReply.text : null,
    recap: wrapup && wrapup.at >= promptAt ? wrapup.text : null,
    checklist: main && main.checklistAt >= promptAt ? main.checklist : [],
    work: summarize(work.events),
    taskIds: work.taskIds,
    currentTaskId: work.currentTaskId,
    lastActivityAt: Math.max(ref.lastActivityAt, events.at(-1)?.at ?? 0),
  };
}

/** Why the session is calling the person, if it is. */
function attentionOf(ref: SessionRef, events: Ev[], promptAt: number, live: LiveInfo | undefined): Attention | null {
  const since = events.filter((e) => e.at >= promptAt);
  const open = since.findLast((e) => e.type === 'question' && !e.answered);
  if (open) {
    const kind = open.status === 'plan' ? 'plan' : open.status === 'permission' ? 'permission' : 'question';
    return { kind, text: open.text, options: open.options ?? [], at: open.at };
  }
  if (live?.status === 'waiting') {
    return { kind: 'permission', text: 'Esperando você aprovar uma ação', options: [], at: live.statusAt };
  }
  return live?.status === 'busy' ? null : afterTurn(ref, since, promptAt);
}

/** How a finished turn can still need the person: it failed, it asks for a decision or it is blocked. */
function afterTurn({ status }: SessionRef, since: Ev[], promptAt: number): Attention | null {
  const lastEvent = since.findLast((e) => e.type !== 'prompt');
  if (lastEvent?.type === 'error') return { kind: 'error', text: lastEvent.text, options: [], at: lastEvent.at };
  const error = status?.error;
  if (error && error.at > promptAt) return { kind: 'error', text: oneLine(error.text, 200), options: [], at: error.at };

  const wrapup = since.findLast((e) => e.type === 'wrapup');
  if (wrapup?.summary) return { kind: 'decision', text: wrapup.summary, options: wrapup.options ?? [], at: wrapup.at };

  const blocked = status?.blocked;
  if (blocked && blocked.at >= promptAt) {
    return { kind: 'blocked', text: oneLine(blocked.text, 240), options: [], at: blocked.at };
  }
  return null;
}
