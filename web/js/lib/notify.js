/* Tells the person a session started calling: the tab title, a highlight and a system notification. */
import { needs, STALE_ATTENTION } from './now.js';

/** @import { SessionView } from '../../../server/types.ts' */

/**
 * @param {(sessionId: string) => void} open
 */
export function createNotifier(open) {
  /** @type {Set<string> | null} */
  let known = null;
  /** Sessions that started calling in the latest update. @type {Set<string>} */
  const fresh = new Set();

  /**
   * @param {SessionView[]} sessions
   * @param {boolean} loading histories are still being read
   */
  function announce(sessions, loading) {
    const waiting = sessions.flatMap((s) =>
      needs(s) && s.attention && Date.now() - s.attention.at < STALE_ATTENTION
        ? [{ id: s.id, title: s.title, attention: s.attention, key: `${s.id}:${s.attention.at}` }]
        : [],
    );
    document.title = waiting.length ? `(${waiting.length}) Torre` : 'Torre';
    fresh.clear();
    if (known) {
      for (const s of waiting) {
        if (known.has(s.key)) continue;
        fresh.add(s.id);
        if ('Notification' in window && Notification.permission === 'granted') {
          const note = new Notification(`${s.title} precisa de você`, { body: s.attention.text, tag: s.id });
          note.onclick = () => {
            window.focus();
            open(s.id);
          };
        }
      }
    }
    // While histories are still loading, older pendencies would look new.
    if (!loading) known = new Set(waiting.map((s) => s.key));
  }

  return { fresh, announce };
}

/**
 * Offers to turn system notifications on, while the browser still allows asking.
 * @param {HTMLElement} button
 */
export function offerNotifications(button) {
  if (!('Notification' in window) || Notification.permission !== 'default') return;
  button.hidden = false;
  button.addEventListener('click', async () => {
    button.hidden = (await Notification.requestPermission()) !== 'default';
  });
}
