/* What is ticked in the picker, before it is saved. It follows the same rules as server/config.ts, which a
   test checks, and uses no DOM. */

/** @import { CatalogSession, Selection } from '../../../server/types.ts' */

/**
 * @param {Selection} saved
 * @param {CatalogSession[]} sessions
 */
export function createSelection(saved, sessions) {
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const picked = {
    projects: new Set(saved.projects),
    sessions: new Set(saved.sessions),
    excluded: new Set(saved.excluded),
    followForks: new Set(saved.followForks),
  };

  const followedByAncestor = (/** @type {CatalogSession} */ session) => {
    const seen = new Set();
    for (let p = session.forkedFrom; p && !seen.has(p); p = byId.get(p)?.forkedFrom ?? null) {
      if (picked.followForks.has(p)) return true;
      seen.add(p);
    }
    return false;
  };
  /** Followed because of its project or an ancestor, without being ticked itself. */
  const covered = (/** @type {CatalogSession} */ s) =>
    !s.archived && (picked.projects.has(s.projectId) || followedByAncestor(s));

  return {
    /** @param {CatalogSession} s */
    isTracked: (s) => !picked.excluded.has(s.id) && (picked.sessions.has(s.id) || covered(s)),

    /**
     * @param {CatalogSession} s
     * @param {boolean} on
     */
    set(s, on) {
      if (on) {
        picked.excluded.delete(s.id);
        if (!covered(s)) picked.sessions.add(s.id);
      } else {
        picked.sessions.delete(s.id);
        if (covered(s)) picked.excluded.add(s.id);
      }
    },

    /**
     * @param {CatalogSession[]} list the sessions of the project on screen
     * @param {string} projectId
     * @param {boolean} on
     */
    setProject(list, projectId, on) {
      for (const s of list) {
        picked.excluded.delete(s.id);
        if (!on) {
          picked.sessions.delete(s.id);
          picked.followForks.delete(s.id);
        }
      }
      if (on) picked.projects.add(projectId);
      else picked.projects.delete(projectId);
    },

    /** @param {string} projectId */
    hasProject: (projectId) => picked.projects.has(projectId),

    /** @param {string} id */
    followsForks: (id) => picked.followForks.has(id),

    /**
     * @param {string} id
     * @param {boolean} on
     */
    setForks(id, on) {
      if (on) picked.followForks.add(id);
      else picked.followForks.delete(id);
    },

    /** @returns {Selection} */
    toJSON: () => ({
      projects: [...picked.projects],
      sessions: [...picked.sessions],
      excluded: [...picked.excluded],
      followForks: [...picked.followForks],
    }),
  };
}
