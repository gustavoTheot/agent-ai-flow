/* Builds what the interface shows from parsed transcripts. */
import type { Settings } from '../config.ts';
import type { Ev, LiveInfo, SessionRef, SessionView, State, TaskView, TimelineItem } from '../types.ts';
import { assignWork, buildKeyIndex } from './assign.ts';
import { type LoadedSession, sessionView } from './session.ts';
import { currentTaskOf, type TaskEvents, taskView } from './task.ts';
import { mergeTimelines, ownEvents, timelineOf } from './timeline.ts';

export function buildState(
  loaded: LoadedSession[],
  live: Map<string, LiveInfo>,
  settings: Settings,
  merged: ReadonlySet<string> = new Set(),
): State {
  const streams = loaded.map(ownEvents);
  const index = buildKeyIndex(streams);
  const byTask = new Map<string, TaskEvents>();
  const sessions: SessionView[] = [];
  const timelines: TimelineItem[][] = [];

  loaded.forEach((session, i) => {
    const events = streams[i];
    const groups = assignWork(session.ref.id, events, index);
    collect(byTask, session.ref, groups);
    const currentTaskId = currentTaskOf(groups);
    sessions.push(
      sessionView(session, events, live.get(session.ref.id), settings, {
        taskIds: [...groups.keys()],
        currentTaskId,
        events: (currentTaskId && groups.get(currentTaskId)) || [],
      }),
    );
    timelines.push(timelineOf(session.ref.id, events, groups));
  });

  const tasks = [...byTask].flatMap(
    ([id, bucket]) => taskView(id, bucket, index, settings.done[id] ?? null, merged.has(id)) ?? [],
  );
  for (const session of sessions) {
    followTask(
      session,
      tasks.find((t) => t.id === session.currentTaskId),
      merged,
    );
  }
  tasks.sort((a, b) => b.work.lastAt - a.work.lastAt);
  sessions.sort((a, b) => b.lastActivityAt - a.lastActivityAt);
  return { sessions, tasks, timeline: mergeTimelines(timelines) };
}

function collect(byTask: Map<string, TaskEvents>, ref: SessionRef, groups: Map<string, Ev[]>): void {
  for (const [id, events] of groups) {
    const bucket: TaskEvents = byTask.get(id) ?? { events: new Map(), owners: new Set() };
    byTask.set(id, bucket);
    for (const event of events) bucket.events.set(event.id, event);
    bucket.owners.add(ref);
  }
}

/** What is known about a task also shows on the card of the session working on it. */
function followTask(session: SessionView, task: TaskView | undefined, merged: ReadonlySet<string>): void {
  if (session.currentTaskId && merged.has(session.currentTaskId)) session.work.merged = true;
  if (!task) return;
  // The task gathers every session and Jira: once it is done there, this card cannot say otherwise.
  if (task.column === 'done') {
    session.work.stage = 'done';
    const proof = task.work.jiraStatus ? `Jira: ${task.work.jiraStatus}` : 'Tarefa em Done';
    session.work.reached.done ??= task.work.reached.done ?? { at: task.work.lastAt, text: proof };
  } else if (task.manualDone !== null) {
    // Reopened by hand.
    session.work.merged = false;
    session.work.stage = task.column === 'backlog' ? null : task.column;
  }
}
