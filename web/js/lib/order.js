/* The order of the cards. Kept free of the DOM, so it is tested without a browser. */

/**
 * Puts the ids shown on screen, in their new order, into the full list. Ids not on screen keep their places.
 * @param {string[]} full
 * @param {string[]} shown
 */
export function merge(full, shown) {
  const visible = new Set(shown);
  const queue = [...shown];
  const merged = full.map((id) => (visible.has(id) ? /** @type {string} */ (queue.shift()) : id));
  return [...merged, ...queue];
}

/**
 * Finished work waits at the end of the list. While it still calls you or is working, it is not over.
 * @param {string | null} stage
 * @param {string} state
 */
export const isFinished = (stage, state) => stage === 'done' && (state === 'idle' || state === 'unseen');
