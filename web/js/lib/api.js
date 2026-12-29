/* Talking to the server and telling the person how it went. */
import { byId } from './dom.js';

const TOAST_MS = 6000;
/** @type {number | undefined} */
let toastTimer;

/** @param {string} message */
export function toast(message) {
  const el = byId('toast');
  el.textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.textContent = '';
  }, TOAST_MS);
}

/** The server only accepts changes from the page it delivered. */
const token = /** @type {HTMLMetaElement} */ (document.querySelector('meta[name="torre-token"]')).content;

/**
 * @param {string} path
 * @param {{ method?: string, body?: unknown }} [options]
 * @returns {Promise<any>}
 */
export async function api(path, { method = 'GET', body } = {}) {
  const response = await fetch(path, {
    method,
    headers: method === 'GET' ? {} : { 'content-type': 'application/json', 'x-torre-token': token },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Falha ${response.status}`);
  return data;
}

/**
 * Runs an action and reports the outcome to the person. Null when it failed.
 * @template T
 * @param {() => Promise<T>} work
 * @param {string | null | ((result: T) => string)} [success]
 * @returns {Promise<T | null>}
 */
export async function act(work, success) {
  try {
    const result = await work();
    if (success) toast(typeof success === 'function' ? success(result) : success);
    return result;
  } catch (error) {
    toast(/** @type {Error} */ (error).message);
    return null;
  }
}
