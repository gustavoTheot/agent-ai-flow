/* Every agent the Torre knows how to follow. A new one is an adapter added to this list. */
import type { AgentInfo, SessionRef } from '../types.ts';
import type { Agent } from './agent.ts';
import { antigravityApp, antigravityCli } from './antigravity/index.ts';
import { claudeAgent } from './claude/index.ts';
import { codexAgent } from './codex/index.ts';
import { cursorAgent } from './cursor/index.ts';
import { openAgent } from './open/index.ts';

export const createAgents = (): Agent[] => [
  claudeAgent(),
  cursorAgent(),
  codexAgent(),
  antigravityApp(),
  antigravityCli(),
  openAgent(),
];

/** What a session's card needs to know about its agent. */
export function describe(agent: Agent, ref: SessionRef): { agent: AgentInfo; resume: string | null } {
  return {
    agent: {
      id: agent.id,
      name: ref.agentName ?? agent.name,
      open: agent.open?.button ?? null,
      newSession: !!agent.newSession,
      send: !!agent.send,
    },
    resume: agent.resumeCommand?.(ref) ?? null,
  };
}
