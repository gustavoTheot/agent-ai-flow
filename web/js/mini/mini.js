/*
 * The mini panel: a small view of who needs you that stays visible while the browser is minimized. Picks, once,
 * the best way this browser has to float it (see miniMode in lib/mini.js) and hides the difference from the page.
 */
import { miniMode } from '../lib/mini.js';
import { createVideoPanel } from './video-panel.js';
import { createWindowPanel } from './window-panel.js';

/** @import { SessionView } from '../../../server/types.ts' */
/** @import { MiniMode } from '../lib/mini.js' */

const SIZE = { width: 380, height: 420 };

/** @typedef {{ requestWindow(options: { width: number, height: number, disallowReturnToOpener?: boolean }): Promise<Window> }} DocumentPip */

/** @returns {DocumentPip | undefined} */
const documentPip = () =>
  /** @type {{ documentPictureInPicture?: DocumentPip }} */ (/** @type {unknown} */ (window)).documentPictureInPicture;

/** @returns {MiniMode} */
function detectMode() {
  const canvas = document.createElement('canvas');
  return miniMode({
    documentPip: Boolean(documentPip()),
    videoPip: 'requestPictureInPicture' in HTMLVideoElement.prototype && document.pictureInPictureEnabled !== false,
    canvasStream: typeof canvas.captureStream === 'function',
  });
}

/** A small ordinary window: what is left when nothing can float. */
const openPopup = async () => window.open('', 'torre-mini', `popup,width=${SIZE.width},height=${SIZE.height}`) ?? null;

/**
 * @param {{
 *   openSession: (id: string) => void,
 *   onReorder?: (ids: string[]) => void,
 *   onSetManual?: (manual: boolean) => void,
 *   onToggle?: (open: boolean) => void,
 * }} options
 */
export function createMini({ openSession, onReorder, onSetManual, onToggle }) {
  const mode = detectMode();
  const onClosed = () => onToggle?.(false);
  const actions = {
    /** @param {string} id */
    openSession(id) {
      window.focus();
      openSession(id);
    },
    openTorre: () => window.focus(),
    reorder: onReorder,
    setManual: onSetManual,
  };
  const panel =
    mode === 'video' || mode === 'video-manual'
      ? createVideoPanel({ manual: mode === 'video-manual', onClosed })
      : createWindowPanel({
          openWindow:
            mode === 'document'
              ? () =>
                  /** @type {DocumentPip} */ (documentPip()).requestWindow({
                    ...SIZE,
                    disallowReturnToOpener: true,
                  })
              : openPopup,
          actions,
          onClosed,
        });

  async function open() {
    if (await panel.open().catch(() => false)) onToggle?.(true);
  }

  return {
    mode,
    /** Warms up what the click will need, on hover or focus of the button. */
    prepare: () => panel.prepare(),
    toggle: () => (panel.isOpen() ? panel.close() : open()),
    /**
     * @param {SessionView[]} sessions
     * @param {{ manual?: boolean, order?: string[] }} [ordering]
     */
    update: (sessions, ordering) => panel.render(sessions, ordering),
  };
}
