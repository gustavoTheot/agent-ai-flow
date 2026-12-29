/* How the picker arranges the sessions: by project, forks under their origin, old ones folded away. No DOM. */

/** @import { CatalogSession } from '../../../server/types.ts' */

/** Untouched for longer than this, a session is folded away. */
export const OLD_AFTER_MS = 30 * 24 * 3600_000;

/**
 * @typedef {object} Project
 * @property {string} id
 * @property {string} name
 * @property {CatalogSession[]} sessions
 */

/** @typedef {{ session: CatalogSession, depth: number }[]} Tree a session and, under it, its forks */

/** @param {CatalogSession[]} list */
const latest = (list) => Math.max(...list.map((s) => s.lastActivityAt));

/** @param {CatalogSession[]} list */
const newestFirst = (list) => [...list].sort((a, b) => b.lastActivityAt - a.lastActivityAt);

/**
 * The most recently active project first.
 * @param {CatalogSession[]} sessions
 * @returns {Project[]}
 */
export function projectsOf(sessions) {
  return [...Map.groupBy(sessions, (s) => s.projectId)]
    .sort(([, a], [, b]) => latest(b) - latest(a))
    .map(([id, list]) => ({ id, name: list[0].projectName, sessions: list }));
}

/**
 * A fork whose origin is not in the list stands on its own.
 * @param {CatalogSession[]} list
 * @returns {Tree[]}
 */
export function forest(list) {
  const ids = new Set(list.map((s) => s.id));
  const forks = Map.groupBy(list, (s) => (s.forkedFrom && ids.has(s.forkedFrom) ? s.forkedFrom : null));
  const under = (/** @type {CatalogSession} */ session, /** @type {number} */ depth) => {
    /** @type {Tree} */
    const tree = [{ session, depth }];
    for (const fork of newestFirst(forks.get(session.id) ?? [])) tree.push(...under(fork, depth + 1));
    return tree;
  };
  return newestFirst(forks.get(null) ?? []).map((root) => under(root, 0));
}

/**
 * A tree stays in sight while any of its sessions is open, was already being followed or was used lately. What
 * is ticked now does not count, so a row never moves under the pointer.
 * @param {Tree[]} trees
 * @param {number} now
 */
export function splitByAge(trees, now) {
  const inUse = (/** @type {Tree} */ tree) =>
    tree.some(({ session: s }) => s.running || s.tracked || now - s.lastActivityAt < OLD_AFTER_MS);
  return { current: trees.filter(inUse), old: trees.filter((tree) => !inUse(tree)) };
}
