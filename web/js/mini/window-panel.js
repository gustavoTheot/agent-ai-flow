/*
 * The panel in a window of its own: an always-on-top Document Picture-in-Picture window (Chrome, Edge) or, when
 * nothing floats, a small ordinary popup. Both are same-origin windows, so the page draws into them directly.
 *
 * Cheap: no connection of its own, redrawn only when the digest signature changes, and patch() keeps the
 * elements already on screen. The characters are static heads, without the animations of the main page.
 */
import { patch } from '../lib/dom.js';
import { digestMini } from '../lib/mini.js';
import { enableMiniDrag } from './drag.js';
import { miniView } from './view.js';

/** @import { SessionView } from '../../../server/types.ts' */
/** @import { MiniActions } from './view.js' */

const STYLES = ['/styles/tokens.css', '/styles/characters.css', '/styles/mini.css'];

/**
 * @param {{ openWindow: () => Promise<Window | null>, actions: MiniActions, onClosed: () => void }} options
 */
export function createWindowPanel({ openWindow, actions, onClosed }) {
  /** @type {Window | null} */
  let win = null;
  /** @type {HTMLElement | null} */
  let root = null;
  /** @type {(() => void) | null} */
  let stopDrag = null;
  let dragging = false;
  let signature = '';
  /** @type {SessionView[]} */
  let sessions = [];
  /** @type {{ manual?: boolean, order?: string[] }} */
  let ordering = {};

  function syncTheme() {
    if (!win) return;
    const theme = document.documentElement.dataset.theme;
    if (theme) win.document.documentElement.dataset.theme = theme;
    else delete win.document.documentElement.dataset.theme;
  }
  const themeWatch = new MutationObserver(syncTheme);

  /** @param {boolean} [force] */
  function draw(force = false) {
    if (!root || dragging) return;
    const digest = digestMini(sessions, Date.now(), undefined, ordering);
    if (!force && digest.signature === signature) return;
    signature = digest.signature;
    root.className = `mini ${digest.tone}`;
    patch(root, miniView(digest, actions));
  }

  /** @param {Window} target */
  function setup(target) {
    const doc = target.document;
    // A popup reopened by name keeps its old content.
    doc.head.replaceChildren();
    doc.body.replaceChildren();
    doc.title = 'Torre';
    doc.documentElement.lang = 'pt-BR';
    for (const href of STYLES) {
      const link = doc.createElement('link');
      link.rel = 'stylesheet';
      link.href = new URL(href, location.href).href;
      doc.head.append(link);
    }
    root = doc.createElement('main');
    doc.body.append(root);
    if (actions.reorder) {
      stopDrag = enableMiniDrag(root, {
        onReorder: (ids) => actions.reorder?.(ids),
        onDragChange(active) {
          dragging = active;
          if (!active) draw();
        },
      });
    }
  }

  function closed() {
    stopDrag?.();
    stopDrag = null;
    dragging = false;
    win = null;
    root = null;
    signature = '';
    themeWatch.disconnect();
    onClosed();
  }

  return {
    prepare() {},
    /** Has to run from a click: browsers only open windows on a gesture. */
    async open() {
      if (win) return true;
      win = await openWindow();
      if (!win) return false;
      setup(win);
      syncTheme();
      themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      win.addEventListener('pagehide', closed, { once: true });
      draw(true);
      return true;
    },
    close: () => win?.close(),
    isOpen: () => win !== null,
    /**
     * @param {SessionView[]} next
     * @param {{ manual?: boolean, order?: string[] }} [nextOrder]
     */
    render(next, nextOrder) {
      sessions = next;
      if (nextOrder) ordering = nextOrder;
      draw();
    },
  };
}
