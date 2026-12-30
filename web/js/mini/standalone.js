/* Standalone entry point for the native floating mini window (/mini.html). */
import { byId, patch } from '../lib/dom.js';
import { digestMini } from '../lib/mini.js';
import { merge } from '../lib/order.js';
import { enableMiniDrag } from './drag.js';
import { miniView } from './view.js';

/** @import { Snapshot } from '../../../server/types.ts' */
/** @import { MiniActions } from './view.js' */

/** @typedef {{ postMessage(body: unknown): void }} NativeBridge */

/** @returns {NativeBridge | undefined} */
const nativeBridge = () =>
  /** @type {{ webkit?: { messageHandlers?: { torre?: NativeBridge } } }} */ (/** @type {unknown} */ (window)).webkit
    ?.messageHandlers?.torre;

const root = byId('root');
const token = /** @type {HTMLMetaElement | null} */ (document.querySelector('meta[name="torre-token"]'))?.content ?? '';

let signature = '';
let dragging = false;
/** @type {Snapshot | null} */
let lastSnapshot = null;
/** Optimistic ordering while PUT /api/order is in flight. @type {{ order: string[], manual: boolean } | null} */
let pendingOrder = null;
/** @type {Set<string> | null} */
let knownAlerts = null;
/** @type {ReturnType<typeof setTimeout> | undefined} */
let ringTimer;

const currentOrdering = () =>
  pendingOrder ?? { order: lastSnapshot?.order ?? [], manual: lastSnapshot?.manual ?? false };

/**
 * @param {string[]} order
 * @param {boolean} manual
 */
async function saveOrder(order, manual) {
  const next = { order, manual };
  pendingOrder = next;
  render(true);
  try {
    const res = await fetch('/api/order', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', 'x-torre-token': token },
      body: JSON.stringify(next),
    });
    if (res.ok && lastSnapshot) Object.assign(lastSnapshot, next);
  } catch {
    /* next SSE update restores server state */
  }
  if (pendingOrder === next) pendingOrder = null;
  render();
}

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
  reorder(shown) {
    void saveOrder(merge(currentOrdering().order, shown), true);
  },
  setManual(manual) {
    void saveOrder(currentOrdering().order, manual);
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
  if (!lastSnapshot || dragging) return;
  const digest = digestMini(lastSnapshot.sessions, Date.now(), undefined, currentOrdering());
  notifyIfNew(digest.alertKeys);
  if (!force && digest.signature === signature) return;
  signature = digest.signature;
  const ringing = root.classList.contains('ring');
  root.className = `mini ${digest.tone}${ringing ? ' ring' : ''}`;
  patch(root, miniView(digest, actions));
}

enableMiniDrag(root, {
  onReorder: (ids) => actions.reorder?.(ids),
  onDragChange(active) {
    dragging = active;
    if (!active) render();
  },
});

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
