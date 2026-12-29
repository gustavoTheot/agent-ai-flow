/* The picker must tick exactly what the server will follow. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { trackedSessions } from '../server/config.ts';
import type { CatalogSession, Selection, SessionRef } from '../server/types.ts';
import { createSelection } from '../web/js/picker/selection.js';

// A session, its fork, a fork of the fork that was archived, and one of another project.
const ROWS = [
  { id: 'a', projectId: 'p1', forkedFrom: null, archived: false },
  { id: 'b', projectId: 'p1', forkedFrom: 'a', archived: false },
  { id: 'c', projectId: 'p1', forkedFrom: 'b', archived: true },
  { id: 'd', projectId: 'p2', forkedFrom: null, archived: false },
];
const sessions = ROWS as CatalogSession[];
const refs = new Map(ROWS.map((r) => [r.id, { ...r, forkedFrom: r.forkedFrom ?? undefined } as SessionRef]));

const subsets = <T>(items: T[]): T[][] =>
  items.reduce<T[][]>((all, item) => all.concat(all.map((set) => [...set, item])), [[]]);

const onServer = (selection: Selection) =>
  trackedSessions({ ...selection, dismissed: {}, done: {}, order: [] }, refs)
    .map((s) => s.id)
    .sort();
const onScreen = (picker: ReturnType<typeof createSelection>) => sessions.filter(picker.isTracked).map((s) => s.id);

test('agrees with the server on every possible choice', () => {
  const some = subsets(ROWS.map((r) => r.id));
  for (const projects of subsets(['p1', 'p2'])) {
    for (const picked of some) {
      for (const excluded of some) {
        for (const followForks of some) {
          const saved = { projects, sessions: picked, excluded, followForks };
          assert.deepEqual(onScreen(createSelection(saved, sessions)), onServer(saved), JSON.stringify(saved));
        }
      }
    }
  }
});

test('unticking a session of a followed project excludes it, and ticking it again undoes that', () => {
  const picker = createSelection({ projects: ['p1'], sessions: [], excluded: [], followForks: [] }, sessions);
  picker.set(sessions[1], false);
  assert.deepEqual(picker.toJSON().excluded, ['b']);
  assert.deepEqual(onServer(picker.toJSON()), ['a']);
  picker.set(sessions[1], true);
  assert.deepEqual(picker.toJSON(), { projects: ['p1'], sessions: [], excluded: [], followForks: [] });
});

test('dropping a whole project forgets its ticks and forks', () => {
  const picker = createSelection({ projects: ['p1'], sessions: ['d'], excluded: [], followForks: ['a'] }, sessions);
  picker.setProject(sessions.slice(0, 3), 'p1', false);
  assert.deepEqual(onScreen(picker), ['d']);
  assert.deepEqual(onServer(picker.toJSON()), ['d']);
});
