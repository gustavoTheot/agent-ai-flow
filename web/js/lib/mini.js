/* What the mini panel shows: counters and the few sessions that matter now. No DOM here, so it is tested
   without a browser. The signature lets the panel skip redrawing when nothing visible changed. */
import { ATTENTION_LABEL } from './format.js';
import { byUrgency, needs, STALE_ATTENTION } from './now.js';
import { currentStage, currentStep, reachedStations, STAGES, tally } from './work.js';

/** @import { Attention, SessionState, SessionView } from '../../../server/types.ts' */
/** @import { Station } from './work.js' */

/** How many sessions fit in the small window without scrolling. */
export const MINI_ROWS = 5;

/**
 * How the panel floats, from the best the browser offers to what every browser has:
 * - `document`: an interactive always-on-top window (Chrome, Edge);
 * - `video`: the panel drawn into a video sent to picture-in-picture (Safari, and others with the video API);
 * - `video-manual`: the same video, popped out by the browser's own button over it (Firefox);
 * - `popup`: a small ordinary window, when nothing floats.
 * @typedef {'document' | 'video' | 'video-manual' | 'popup'} MiniMode
 */

/**
 * @param {{ documentPip: boolean, videoPip: boolean, canvasStream: boolean }} caps
 * @returns {MiniMode}
 */
export function miniMode({ documentPip, videoPip, canvasStream }) {
  if (documentPip) return 'document';
  if (canvasStream) return videoPip ? 'video' : 'video-manual';
  return 'popup';
}

const DETAIL_MAX = 140;

/** @type {Record<SessionState, string>} */
const STATUS_SHORT = {
  needs_you: 'Confirmar',
  error: 'Com erro',
  working: 'Trabalhando',
  unseen: 'Terminou',
  idle: 'Parada',
};

/** @type {Record<Attention['kind'], string>} */
const CONFIRM_LABEL = {
  permission: 'Confirmação manual',
  plan: 'Aprovar plano',
  question: 'Responder',
  decision: 'Decisão sua',
  blocked: 'Bloqueado',
  error: 'Com erro',
};

/**
 * @typedef {object} MiniRow
 * @property {string} id
 * @property {string} title
 * @property {string} project
 * @property {string | null} branch
 * @property {string} agent
 * @property {SessionState} state
 * @property {string} statusLabel
 * @property {Attention['kind'] | null} attentionKind
 * @property {Station | null} stage
 * @property {number} stageIndex
 * @property {boolean[]} reached
 * @property {string} detail
 * @property {string | null} step
 * @property {{ passed: number, failed: number, running: number }} tests
 * @property {string} when
 */

/**
 * @typedef {object} MiniDigest
 * @property {{ asking: number, working: number, unseen: number, total: number }} counts
 * @property {'alert' | 'busy' | 'calm'} tone
 * @property {MiniRow[]} rows
 * @property {boolean} manual whether the person's own priority order is active
 * @property {string[]} alertKeys unique keys of sessions currently waiting for confirmation
 * @property {number} hidden sessions that matter but did not fit
 * @property {string} signature
 */

/** Strips common markdown syntax so summaries read cleanly as plain text. @param {string} text */
const cleanMarkdown = (text) =>
  text
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(^|\n)\s{0,3}(#{1,6}\s+|[-*]\s+|>\s*)/g, '$1')
    .replace(/\*\*|__|`/g, '');

/** @param {string} text */
const short = (text) => {
  const flat = cleanMarkdown(text).replace(/\s+/g, ' ').trim();
  return flat.length > DETAIL_MAX ? `${flat.slice(0, DETAIL_MAX - 1)}…` : flat;
};

/**
 * Relative time computed from `now`, keeping this module deterministic for tests.
 * @param {number} at
 * @param {number} now
 */
function relativeTime(at, now) {
  if (!at) return '';
  const minutes = Math.max(0, Math.round((now - at) / 60_000));
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `há ${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `há ${hours}h`;
  return `há ${Math.round(hours / 24)}d`;
}

/** @param {SessionView} s */
function detailOf(s) {
  if (needs(s) && s.attention) return short(`${ATTENTION_LABEL[s.attention.kind]}: ${s.attention.text}`);
  if (s.state === 'working') {
    const step = currentStep(s.checklist);
    return short(s.activity ?? step ?? 'Processando…');
  }
  return short(s.recap ?? s.lastReply ?? 'Turn concluído');
}

/**
 * @param {SessionView[]} sessions
 * @param {number} now
 * @param {number} [limit]
 * @param {{ manual?: boolean, order?: string[] }} [ordering]
 * @returns {MiniDigest}
 */
export function digestMini(sessions, now, limit = MINI_ROWS, ordering = {}) {
  const recent = (/** @type {SessionView} */ s) => now - (s.attention?.at ?? s.lastActivityAt) < STALE_ATTENTION;
  const asking = sessions.filter((s) => needs(s) && recent(s));
  const working = sessions.filter((s) => s.state === 'working');
  const unseen = sessions.filter((s) => s.state === 'unseen' && recent(s));
  const pool = [...asking, ...working, ...unseen];
  const manual = ordering.manual === true;
  const order = ordering.order ?? [];
  /** @type {SessionView[]} */
  let relevant;
  if (manual && order.length) {
    const byId = new Map(pool.map((s) => [s.id, s]));
    const placed = order.flatMap((id) => byId.get(id) ?? []);
    const placedSet = new Set(placed);
    relevant = [...placed, ...pool.filter((s) => !placedSet.has(s)).sort(byUrgency)];
  } else {
    relevant = pool.sort(byUrgency);
  }

  const rows = relevant.slice(0, limit).map((s) => {
    const stage = currentStage(s.work);
    const stations = reachedStations(s.work);
    const counts = tally(s.work.tests);
    const step = s.state === 'working' ? currentStep(s.checklist) : null;
    const at = s.attention?.at ?? s.lastActivityAt;
    return {
      id: s.id,
      title: s.title,
      project: s.projectName,
      branch: s.branch,
      agent: s.agent.name,
      state: s.state,
      statusLabel: needs(s) && s.attention ? CONFIRM_LABEL[s.attention.kind] : STATUS_SHORT[s.state],
      attentionKind: needs(s) ? (s.attention?.kind ?? null) : null,
      stage,
      stageIndex: stage ? STAGES.indexOf(stage) : -1,
      reached: STAGES.map((st) => stations.has(st)),
      detail: detailOf(s),
      step: step && step !== s.activity ? short(step) : null,
      tests: { passed: counts.passed, failed: counts.failed, running: counts.running },
      when: relativeTime(at, now),
    };
  });
  const counts = { asking: asking.length, working: working.length, unseen: unseen.length, total: sessions.length };
  const tone = counts.asking ? 'alert' : counts.working ? 'busy' : 'calm';
  const hidden = relevant.length - rows.length;
  const alertKeys = asking.map((s) => `${s.id}:${s.attention?.at ?? s.lastActivityAt}`);
  return { counts, tone, rows, manual, alertKeys, hidden, signature: JSON.stringify([counts, rows, manual, hidden]) };
}
