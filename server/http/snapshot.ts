/* The shapes the browser reads: the live state and the catalogue of sessions. */
import type { Runs } from '../agents/runs.ts';
import type { Store } from '../store.ts';
import type { CatalogView, Snapshot } from '../types.ts';

export function snapshot(store: Store, runs: Runs): Snapshot {
  const { projects, sessions, followForks, order, manual } = store.settings;
  return {
    ...store.state,
    runs: runs.list(),
    loading: store.loading,
    order,
    manual: manual ?? order.length > 0,
    configured: projects.length + sessions.length + followForks.length > 0,
  };
}

export function catalogView(store: Store): CatalogView {
  const tracked = new Set(store.tracked().map((r) => r.id));
  const all = [...store.sessions.values()].map((r) => ({
    id: r.id,
    agent: r.agent === 'claude' ? null : (r.agentName ?? store.agent(r.agent)?.name ?? r.agent),
    title: r.title,
    projectId: r.projectId,
    projectName: r.projectName,
    forkedFrom: r.forkedFrom ?? null,
    archived: r.archived,
    running: store.isRunning(r),
    lastActivityAt: r.lastActivityAt,
    tracked: tracked.has(r.id),
  }));
  const { projects, sessions, excluded, followForks } = store.settings;
  return { sessions: all, selection: { projects, sessions, excluded, followForks } };
}
