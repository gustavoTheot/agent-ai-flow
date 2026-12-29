/* What can be done with a session from any screen. */
import { act, api, toast } from './api.js';

/** @param {string} id */
export const sessionUrl = (id) => `/api/sessions/${encodeURIComponent(id)}`;

/**
 * Takes the person to the session, the way its agent allows.
 * @param {string} id
 * @param {boolean} [announce]
 */
export function openSession(id, announce = true) {
  const done = announce ? (/** @type {{ message: string }} */ r) => r.message : null;
  return act(() => api(`${sessionUrl(id)}/open`, { method: 'POST' }), done);
}

/**
 * @param {string} text
 * @param {string} message
 */
export async function copy(text, message) {
  try {
    await navigator.clipboard.writeText(text);
    toast(message);
  } catch {
    toast('Não consegui copiar. Selecione o texto e copie manualmente.');
  }
}
