/* A task as the board shows it, gathered from every session that worked on it. */
import { isWorkBranch, oneLine } from '../text.ts';
import type { Ev, SessionRef, TaskView } from '../types.ts';
import type { KeyIndex } from './assign.ts';
import { columnOf, summarize } from './summary.ts';

export interface TaskEvents {
  events: Map<string, Ev>;
  owners: Set<SessionRef>;
}

const STAGE_EVENTS = new Set(['plan', 'probe', 'browser', 'test', 'edit', 'commit', 'push', 'pr', 'merge']);
/** Without one of these a task was only read while looking around, not worked on. */
const WORKED_ON = new Set([
  'edit',
  'test',
  'commit',
  'push',
  'pr',
  'plan',
  'jira_create',
  'jira_update',
  'jira_status',
]);

/** Code work decides what a session is on; Jira housekeeping only when there is nothing else. */
const rankOf = ({ type }: Ev): number => {
  if (STAGE_EVENTS.has(type)) return 2;
  return type.startsWith('jira_') && type !== 'jira_seen' ? 1 : 0;
};

export function currentTaskOf(groups: Map<string, Ev[]>): string | null {
  let best: { id: string | null; rank: number; at: number } = { id: null, rank: 0, at: 0 };
  for (const [id, events] of groups) {
    for (const event of events) {
      const rank = rankOf(event);
      if (rank && (rank > best.rank || (rank === best.rank && event.at >= best.at))) {
        best = { id, rank, at: event.at };
      }
    }
  }
  return best.id;
}

/** The last commit message describes a branch better than whatever was typed first. */
function titleFrom(events: Ev[], branch: string | null): string | null {
  const commit = events
    .filter((e) => e.type === 'commit' && !/^Commit: (commit|Merge\b)/.test(e.text))
    .sort((a, b) => a.at - b.at)
    .at(-1);
  if (commit) return commit.text.replace(/^Commit: /, '');
  const name = branch?.split('/').at(-1)?.replace(/[-_]+/g, ' ');
  return name ? name.charAt(0).toUpperCase() + name.slice(1) : null;
}

function branchOf(id: string, events: Ev[], index: KeyIndex): string | null {
  if (id.startsWith('branch:')) return id.slice(7);
  return events.findLast((e) => isWorkBranch(e.branch) && index.branchKey.get(e.branch) === id)?.branch ?? null;
}

export function taskView(
  id: string,
  bucket: TaskEvents,
  index: KeyIndex,
  manualDone: boolean | null,
  merged: boolean,
): TaskView | null {
  const events = [...bucket.events.values()];
  if (!events.some((e) => WORKED_ON.has(e.type))) return null;

  const work = summarize(events);
  work.merged ||= merged;
  const owners = [...bucket.owners];
  const branch = branchOf(id, events, index);
  const firstPrompt = events.find((e) => e.type === 'prompt')?.text;
  return {
    id,
    key: /^[A-Z][A-Z0-9]*-\d+$/.test(id) ? id : null,
    branch,
    title: work.jiraSummary || titleFrom(events, branch) || (firstPrompt ? oneLine(firstPrompt, 110) : id),
    projectIds: [...new Set(owners.map((o) => o.projectId))],
    projectName: [...new Set(owners.map((o) => o.projectName))].join(', '),
    sessionIds: owners.map((o) => o.id),
    column: columnOf(work, manualDone),
    work,
    manualDone,
  };
}
