/* What happened, newest first: for all sessions together and for a single one. */
import { oneLine } from '../text.ts';
import type { Ev, TimelineItem } from '../types.ts';
import { buildKeyIndex, explicitKeys } from './assign.ts';
import type { LoadedSession } from './session.ts';

const TIMELINE_TYPES = new Set([
  'prompt',
  'plan',
  'test',
  'commit',
  'push',
  'pr',
  'merge',
  'jira_create',
  'jira_update',
  'jira_status',
  'question',
  'error',
]);
const TIMELINE_LIMIT = 250;
const HISTORY_LIMIT = 200;

/** Forks copy the parent's history; only what happened after the fork belongs to them. */
export function ownEvents(session: LoadedSession): Ev[] {
  const since = session.ref.forkedFrom ? session.ref.createdAt - 5_000 : 0;
  return [session.main, ...session.subagents]
    .flatMap((p) => p?.events ?? [])
    .filter((e) => e.at >= since)
    .sort((a, b) => a.at - b.at);
}

const itemOf = (sessionId: string, taskId: string | null, e: Ev): TimelineItem => ({
  at: e.at,
  sessionId,
  taskId,
  type: e.type,
  text: e.text,
  result: e.result,
  url: e.url,
});

/** The events of one session worth a line in the general timeline. */
export function timelineOf(sessionId: string, events: Ev[], groups: Map<string, Ev[]>): TimelineItem[] {
  const taskOfEvent = new Map<string, string>();
  for (const [id, list] of groups) for (const event of list) taskOfEvent.set(event.id, id);
  return events
    .filter((e) => TIMELINE_TYPES.has(e.type) && (!e.subagent || e.type === 'test'))
    .map((e) => {
      const item = itemOf(sessionId, taskOfEvent.get(e.id) ?? null, e);
      return e.type === 'prompt' ? { ...item, text: oneLine(e.text, 120) } : item;
    });
}

/** Ten attachments in a row are one fact, not ten lines. */
function collapseRepeats(items: TimelineItem[]): TimelineItem[] {
  const out: (TimelineItem & { times: number })[] = [];
  for (const item of items) {
    const previous = out.at(-1);
    const repeated =
      previous &&
      previous.sessionId === item.sessionId &&
      previous.text === item.text &&
      previous.result === item.result;
    if (repeated) previous.times += 1;
    else out.push({ ...item, times: 1 });
  }
  return out.map(({ times, ...item }) => (times > 1 ? { ...item, text: `${item.text} (${times}×)` } : item));
}

export function mergeTimelines(timelines: TimelineItem[][]): TimelineItem[] {
  const all = timelines.flat().sort((a, b) => b.at - a.at);
  return collapseRepeats(all).slice(0, TIMELINE_LIMIT);
}

/** Everything that happened in one session, newest first, for the detail panel. */
export function sessionHistory(session: LoadedSession): TimelineItem[] {
  const events = ownEvents(session);
  const index = buildKeyIndex([events]);
  return events
    .filter((e) => e.type !== 'read' && e.type !== 'jira_seen')
    .slice(-HISTORY_LIMIT)
    .reverse()
    .map((e) => itemOf(session.ref.id, explicitKeys(e, index)[0] ?? null, e));
}
