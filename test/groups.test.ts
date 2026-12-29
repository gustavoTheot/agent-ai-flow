/* How the picker arranges what it lists. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CatalogSession } from '../server/types.ts';
import { forest, OLD_AFTER_MS, projectsOf, splitByAge, type Tree } from '../web/js/picker/groups.js';

const now = Date.parse('2026-06-01T12:00:00Z');
const session = (id: string, ageDays: number, over: Partial<CatalogSession> = {}): CatalogSession => ({
  id,
  agent: null,
  title: id,
  projectId: 'p1',
  projectName: 'shop',
  forkedFrom: null,
  archived: false,
  running: false,
  lastActivityAt: now - ageDays * 24 * 3600_000,
  tracked: false,
  ...over,
});
const shape = (trees: Tree[]) => trees.map((t) => t.map(({ session: s, depth }) => `${s.id}:${depth}`));

test('projects come with the most recently active first', () => {
  const projects = projectsOf([session('a', 9), session('b', 1, { projectId: 'p2', projectName: 'api' })]);
  assert.deepEqual(
    projects.map((p) => p.name),
    ['api', 'shop'],
  );
});

test('forks sit under their origin, and alone when the origin is not listed', () => {
  const list = [
    session('origin', 5),
    session('fork', 1, { forkedFrom: 'origin' }),
    session('deeper', 2, { forkedFrom: 'fork' }),
    session('orphan', 3, { forkedFrom: 'gone' }),
  ];
  assert.deepEqual(shape(forest(list)), [['orphan:0'], ['origin:0', 'fork:1', 'deeper:2']]);
});

test('only trees with nothing recent, open or followed are folded away', () => {
  const old = OLD_AFTER_MS / (24 * 3600_000) + 1;
  const list = [
    session('recent', 1),
    session('stale', old),
    session('open', old, { running: true }),
    session('followed', old, { tracked: true }),
    session('parent', old),
    session('child', 2, { forkedFrom: 'parent' }),
  ];
  const { current, old: folded } = splitByAge(forest(list), now);
  assert.deepEqual(shape(folded), [['stale:0']]);
  assert.equal(current.flat().length, 5);
});
