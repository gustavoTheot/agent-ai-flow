/* Standalone entry point for the native floating mini window (/mini.html). */
import { byId, patch } from '../lib/dom.js';
import { digestMini } from '../lib/mini.js';
import { miniView } from './view.js';

/** @import { Snapshot } from '../../../server/types.ts' */
/** @import { MiniActions } from './view.js' */

/** @typedef {{ postMessage(body: unknown): void }} NativeBridge */

/** @returns {NativeBridge | undefined} */
const nativeBridge = () =>
  /** @type {{ webkit?: { messageHandlers?: { torre?: NativeBridge } } }} */ (/** @type {unknown} */ (window)).webkit
    ?.messageHandlers?.torre;

const root = byId('root');
let signature = '';
/** @type {Snapshot | null} */
let lastSnapshot = null;
/** @type {Set<string> | null} */
let knownAlerts = null;
/** @type {ReturnType<typeof setTimeout> | undefined} */
let ringTimer;

/** @param {string} url */
function openExternal(url) {
  const bridge = nativeBridge();
  if (bridge) bridge.postMessage({ action: 'open', url });
  else window.open(url, '_blank');
}

/** @type {MiniActions} */
const actions = {
  openSession(id) {
    openExternal(`${location.origin}/#agora/s/${encodeURIComponent(id)}`);
  },
  openTorre() {
    openExternal(`${location.origin}/#agora`);
  },
  close() {
    const bridge = nativeBridge();
    if (bridge) bridge.postMessage({ action: 'close' });
    else window.close();
  },
  drag: nativeBridge() ? () => nativeBridge()?.postMessage({ action: 'drag' }) : undefined,
};

/** @param {string[]} alertKeys */
function notifyIfNew(alertKeys) {
  if (knownAlerts) {
    const hasNew = alertKeys.some((key) => !knownAlerts?.has(key));
    if (hasNew) {
      nativeBridge()?.postMessage({ action: 'attention' });
      root.classList.add('ring');
      clearTimeout(ringTimer);
      ringTimer = setTimeout(() => root.classList.remove('ring'), 2500);
    }
  }
  knownAlerts = new Set(alertKeys);
}

/** @param {boolean} [force] */
function render(force = false) {
  if (!lastSnapshot) return;
  const digest = digestMini(lastSnapshot.sessions, Date.now());
  notifyIfNew(digest.alertKeys);
  if (!force && digest.signature === signature) return;
  signature = digest.signature;
  const ringing = root.classList.contains('ring');
  root.className = `mini ${digest.tone}${ringing ? ' ring' : ''}`;
  patch(root, miniView(digest, actions));
}

function connect() {
  const events = new EventSource('/api/events');
  events.onmessage = (message) => {
    lastSnapshot = JSON.parse(message.data);
    render();
  };
}

// Refresh relative timestamps ("há 1m", "há 2m") once a minute even if no SSE event arrives.
setInterval(() => render(), 30_000);
connect();
