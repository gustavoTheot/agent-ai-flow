/* The button that takes you to a session: the agent's own way of opening it, or the command that continues it. */
import { h } from '../lib/dom.js';
import { copy } from '../lib/sessions.js';

/** @import { SessionView } from '../../../server/types.ts' */

/**
 * @param {SessionView} session
 * @param {(id: string) => unknown} openSession
 */
export function reachButton({ id, agent, resume }, openSession) {
  if (agent.open) return h('button', { type: 'button', class: 'button', onclick: () => openSession(id) }, agent.open);
  if (!resume) return null;
  const copyCommand = () => copy(resume, 'Comando copiado. Cole em um terminal.');
  return h('button', { type: 'button', class: 'button', onclick: copyCommand }, 'Copiar comando');
}
