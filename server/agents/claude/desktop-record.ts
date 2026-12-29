/* The record the Claude desktop app keeps for each of its sessions. */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Json } from '../shared/json.ts';

export interface DesktopMeta {
  id: string;
  cliSessionId: string;
  priorCliSessionIds: string[];
  cwd: string;
  originCwd?: string;
  repoRoot?: string;
  title?: string;
  archived: boolean;
  forkedFrom?: string;
  createdAt: number;
  lastActivityAt: number;
  lastFocusedAt: number;
  turnEndedAt: number;
  model?: string;
  summary?: { category: string; detail: string; needsAction: string; current: boolean };
  error?: { text: string; at: number };
}

/** null: not a session record. undefined: unreadable right now. */
export async function readDesktop(file: string): Promise<DesktopMeta | null | undefined> {
  let d: Json;
  try {
    d = JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return undefined;
  }
  if (!d.sessionId || !d.cliSessionId || !d.cwd) return null;
  const commonDir: string | undefined = d.gitAnchors?.[0]?.commonDir;
  return {
    id: d.sessionId,
    cliSessionId: d.cliSessionId,
    priorCliSessionIds: d.priorCliSessionIds ?? [],
    cwd: d.cwd,
    originCwd: d.originCwd,
    repoRoot: commonDir && /[\\/]\.git$/.test(commonDir) ? path.dirname(commonDir) : undefined,
    title: d.title,
    archived: !!d.isArchived,
    forkedFrom: d.forkedFromSessionId,
    createdAt: d.createdAt ?? 0,
    lastActivityAt: d.lastActivityAt ?? 0,
    lastFocusedAt: d.lastFocusedAt ?? 0,
    turnEndedAt: d.lastTurnEdgeAt ?? 0,
    model: d.model,
    summary: summaryOf(d),
    error: d.error ? { text: String(d.error), at: d.errorAt ?? 0 } : undefined,
  };
}

/** The app's own reading of how the last turn ended. */
function summaryOf(d: Json): DesktopMeta['summary'] {
  const summary = d.postTurnSummary;
  if (!summary) return undefined;
  return {
    category: summary.status_category ?? '',
    detail: summary.status_detail ?? '',
    needsAction: summary.needs_action ?? '',
    current: !d.lastAssistantUuid || d.postTurnSummaryFor === d.lastAssistantUuid,
  };
}
