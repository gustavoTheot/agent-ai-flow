/* Which sessions the "Agora" view shows and in which order. No DOM here, so it is tested without a browser. */
import { plural } from './format.js';
import { isFinished } from './order.js';
import { currentStage } from './work.js';

/** @import { SessionState, SessionView } from '../../../server/types.ts' */

export const DAY = 86_400_000;
export const STALE_ATTENTION = 3 * DAY;
const STALE_IDLE = 7 * DAY;
/** @type {Record<SessionState, number>} */
const URGENCY = { needs_you: 0, error: 0, working: 1, unseen: 2, idle: 3 };

/** @param {SessionView} s */
export const needs = (s) => s.state === 'needs_you' || s.state === 'error';

/** @param {SessionView} s */
const calledAt = (s) => s.attention?.at ?? s.lastActivityAt;

/**
 * @param {SessionView} a
 * @param {SessionView} b
 */
export function byUrgency(a, b) {
  if (URGENCY[a.state] !== URGENCY[b.state]) return URGENCY[a.state] - URGENCY[b.state];
  // A working session changes every few seconds; ordering by that would make the cards jump.
  if (a.state === 'working') return a.title.localeCompare(b.title);
  return calledAt(b) - calledAt(a) || a.id.localeCompare(b.id);
}

/**
 * Splits the sessions into the lists of the view and writes its headline.
 * @param {SessionView[]} sessions
 * @param {{ manual: boolean, order: string[] }} ordering
 * @param {number} now
 */
export function arrangeNow(sessions, { manual, order }, now) {
  const age = (/** @type {SessionView} */ s) => now - calledAt(s);
  const isOld = (/** @type {SessionView} */ s) => needs(s) && age(s) >= STALE_ATTENTION;
  const isDormant = (/** @type {SessionView} */ s) => !needs(s) && s.state !== 'working' && age(s) >= STALE_IDLE;

  const byId = new Map(sessions.map((s) => [s.id, s]));
  // In "my order", what the person placed comes first and is never folded away.
  const placed = manual ? order.flatMap((id) => byId.get(id) ?? []) : [];
  const rest = sessions.filter((s) => !placed.includes(s)).sort(byUrgency);
  const main = [...placed, ...rest.filter((s) => !isOld(s) && !isDormant(s))];
  // Finished ones go to the end in both orders, in a list of their own so a card cannot be dragged across.
  const finished = (/** @type {SessionView} */ s) => isFinished(currentStage(s.work), s.state);

  const total = (/** @type {(s: SessionView) => boolean} */ test) => sessions.filter(test).length;
  const asking = total((s) => needs(s) && !isOld(s));
  const busy = total((s) => s.state === 'working');
  const unseen = total((s) => s.state === 'unseen' && age(s) < STALE_ATTENTION);
  const parts = [
    asking ? `${plural(asking, 'sessão espera', 'sessões esperam')} você` : 'Nenhuma sessão espera você',
    busy ? `${busy} trabalhando` : null,
    unseen ? `${plural(unseen, 'terminou', 'terminaram')} sem você ver` : null,
  ].filter(Boolean);

  return {
    headline: parts.length > 1 ? `${parts.slice(0, -1).join(', ')} e ${parts.at(-1)}` : `${parts[0]}`,
    main,
    running: main.filter((s) => !finished(s)),
    closed: main.filter(finished),
    old: rest.filter(isOld),
    dormant: rest.filter(isDormant),
  };
}
