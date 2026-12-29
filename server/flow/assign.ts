/* Decides which piece of work (a Jira key or a branch) each event of a session belongs to. */
import { rules } from '../rules.ts';
import { isWorkBranch, looseKeys } from '../text.ts';
import type { Ev } from '../types.ts';

export interface KeyIndex {
  prefixes: Set<string>;
  branchKey: Map<string, string>;
}

interface Cycle {
  events: Ev[];
}

const BUFFER_CYCLES = 6;
const BUFFER_MS = 24 * 3600_000;
const WORK_TYPES = new Set(['edit', 'test', 'commit', 'push', 'pr', 'merge']);

/** Learns which key prefixes are real task projects and which branch belongs to which key. */
export function buildKeyIndex(streams: Ev[][]): KeyIndex {
  const prefixes = new Set<string>(rules.taskPrefixes);
  for (const events of streams) {
    for (const event of events) for (const key of event.keys ?? []) prefixes.add(key.split('-')[0]);
  }
  const branchKey = new Map<string, string>();
  for (const events of streams) {
    for (const event of events) {
      if (!isWorkBranch(event.branch) || branchKey.has(event.branch)) continue;
      const fromName = looseKeys(event.branch).find((k) => prefixes.has(k.split('-')[0]));
      if (fromName) branchKey.set(event.branch, fromName);
    }
  }
  for (const events of streams) linkDocumentedBranches(events, branchKey);
  return { prefixes, branchKey };
}

/** A branch delivered first and documented in Jira afterwards belongs to the task created then. */
function linkDocumentedBranches(events: Ev[], branchKey: Map<string, string>): void {
  const linked = new Set(branchKey.values());
  let delivered: { branch: string; at: number } | null = null;
  for (const cycle of cyclesOf(events)) {
    for (const event of cycle.events) {
      if ((event.type === 'commit' || event.type === 'push' || event.type === 'pr') && isWorkBranch(event.branch)) {
        delivered = { branch: event.branch, at: event.at };
      }
    }
    const created = [...new Set(cycle.events.filter((e) => e.type === 'jira_create').flatMap((e) => e.keys ?? []))];
    // With several tasks created at once there is no telling which one is the branch.
    if (created.length !== 1 || !delivered || linked.has(created[0]) || branchKey.has(delivered.branch)) continue;
    if (cycle.events[0].at - delivered.at > BUFFER_MS) continue;
    branchKey.set(delivered.branch, created[0]);
    linked.add(created[0]);
    delivered = null;
  }
}

export function explicitKeys(event: Ev, index: KeyIndex): string[] {
  const keys = new Set(event.keys ?? []);
  for (const candidate of event.candidates ?? []) if (index.prefixes.has(candidate.split('-')[0])) keys.add(candidate);
  return [...keys];
}

const branchId = (branch: string, index: KeyIndex) => index.branchKey.get(branch) ?? `branch:${branch}`;

/** One request and everything that followed it. */
function cyclesOf(events: Ev[]): Cycle[] {
  const cycles: Cycle[] = [{ events: [] }];
  for (const event of events) {
    if (event.type === 'prompt') cycles.push({ events: [] });
    cycles[cycles.length - 1].events.push(event);
  }
  return cycles.filter((c) => c.events.length);
}

/** The keys a request names, or else the branches it worked on. */
function idsOf({ events }: Cycle, index: KeyIndex): Set<string> {
  const keys = new Set(events.filter((e) => e.type !== 'jira_seen').flatMap((e) => explicitKeys(e, index)));
  if (keys.size) return keys;
  const worked = events.filter((e) => WORK_TYPES.has(e.type));
  return new Set(worked.flatMap((e) => (isWorkBranch(e.branch) ? [branchId(e.branch, index)] : [])));
}

/**
 * Assigns each event of one session to zero or more work ids.
 * A request with no key yet is held back and attached to the key that shows up right after it,
 * because planning and coding often happen before the Jira task or the branch exists.
 */
export function assignWork(sessionId: string, events: Ev[], index: KeyIndex): Map<string, Ev[]> {
  const groups = new Map<string, Ev[]>();
  const put = (id: string, event: Ev) => {
    const list = groups.get(id);
    if (list) list.push(event);
    else groups.set(id, [event]);
  };
  let buffer: Cycle[] = [];
  let last: { id: string; at: number } | null = null;

  for (const cycle of cyclesOf(events)) {
    const ids = idsOf(cycle, index);
    if (!ids.size) {
      buffer.push(cycle);
      if (buffer.length > BUFFER_CYCLES) buffer.shift();
      continue;
    }

    const main = ids.size === 1 ? [...ids][0] : mainId(cycle.events, ids, index);
    const start = cycle.events[0].at;
    for (const held of buffer) {
      if (main && start - held.events[0].at < BUFFER_MS) for (const event of held.events) put(main, event);
    }
    buffer = [];
    if (main) last = { id: main, at: cycle.events[cycle.events.length - 1].at };

    for (const event of cycle.events) {
      const own = explicitKeys(event, index);
      if (own.length) for (const k of own) put(k, event);
      else if (main) put(main, event);
    }
  }

  const untracked = untrackedId(sessionId, buffer, last);
  if (untracked) for (const cycle of buffer) for (const event of cycle.events) put(untracked, event);
  return groups;
}

/** Where the requests left over at the end go; null when they are only conversation. */
function untrackedId(sessionId: string, held: Cycle[], last: { id: string; at: number } | null): string | null {
  if (!held.length) return null;
  if (held.some((c) => c.events.some((e) => WORK_TYPES.has(e.type) || e.type === 'plan'))) {
    return `work:${sessionId}:${held[0].events[0].id}`;
  }
  // A trailing request that only looks or tests ("o back subiu, testa") continues the previous work.
  return last && held[0].events[0].at - last.at < BUFFER_MS ? last.id : null;
}

/** When one request touches several keys, code work goes to the key of the branch it happened on. */
function mainId(events: Ev[], ids: Set<string>, index: KeyIndex): string | null {
  for (const event of events) {
    if (!WORK_TYPES.has(event.type) || !isWorkBranch(event.branch)) continue;
    const id = branchId(event.branch, index);
    if (ids.has(id)) return id;
  }
  return null;
}
