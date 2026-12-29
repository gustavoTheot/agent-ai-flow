/* The address of the page says which view is open and what is in the drawer: #view or #view/s/<session>
   or #view/t/<task>. */

export const VIEWS = ['agora', 'tarefas', 'historico'];
const KINDS = new Map([
  ['s', 'session'],
  ['t', 'task'],
]);

/** @param {string} hash */
export function parseHash(hash) {
  const [name, type, id] = hash.slice(1).split('/');
  const kind = KINDS.get(type);
  return {
    view: VIEWS.includes(name) ? name : 'agora',
    detail: id && kind ? { kind, id: decodeURIComponent(id) } : null,
  };
}

/**
 * Opens the drawer on top of the current view.
 * @param {'s' | 't'} type
 * @param {string} id
 */
export function goTo(type, id) {
  location.hash = `${parseHash(location.hash).view}/${type}/${encodeURIComponent(id)}`;
}
