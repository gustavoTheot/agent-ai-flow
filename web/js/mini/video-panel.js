/*
 * The panel as a video: drawn on a canvas, streamed into a <video> and floated with picture-in-picture. It is
 * the only always-on-top surface Safari and Firefox give a page. The video is read-only; the floating window's own
 * button brings the tab back.
 *
 * Cheap: the canvas is only drawn when the digest or the theme changes, and the stream only sends a frame then.
 */
import { digestMini } from '../lib/mini.js';
import { drawPanel, VIDEO_ROWS, VIDEO_SIZE } from './canvas.js';

/** @import { SessionView } from '../../../server/types.ts' */
/** @import { Palette } from './canvas.js' */

const TOKENS = ['bg', 'card', 'well', 'ink', 'ink-2', 'line', 'path', 'sun', 'sun-soft', 'sun-text', 'sky', 'sky-soft'];
const MORE_TOKENS = ['leaf', 'leaf-soft', 'coral', 'coral-soft', 'mist', 'mist-soft'];

/** The theme tokens use light-dark(), so they are resolved through an element. @returns {Palette} */
function readPalette() {
  const probe = document.createElement('span');
  document.body.append(probe);
  /** @type {Palette} */
  const palette = {};
  for (const token of [...TOKENS, ...MORE_TOKENS]) {
    probe.style.color = `var(--${token})`;
    palette[token] = getComputedStyle(probe).color;
  }
  probe.remove();
  return palette;
}

/** @typedef {HTMLVideoElement & { requestPictureInPicture?: () => Promise<unknown> }} PipVideo */

/**
 * @param {{ manual: boolean, onClosed: () => void }} options `manual` when the browser has no picture-in-picture
 *   API and the person pops the video out with the browser's own button (Firefox).
 */
export function createVideoPanel({ manual, onClosed }) {
  /** @type {{ canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, video: PipVideo, dock: HTMLElement } | null} */
  let parts = null;
  /** `prepared`: the video already plays, hidden, waiting for the click. @type {'off' | 'prepared' | 'open'} */
  let phase = 'off';
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let giveUp;
  let signature = '';
  /** @type {Palette | null} */
  let palette = null;
  /** @type {SessionView[]} */
  let sessions = [];
  /** @type {{ manual?: boolean, order?: string[] }} */
  let ordering = {};

  const refreshTheme = () => {
    palette = null;
    draw(true);
  };
  const themeWatch = new MutationObserver(refreshTheme);
  const scheme = matchMedia('(prefers-color-scheme: dark)');

  function build() {
    if (parts) return parts;
    const canvas = document.createElement('canvas');
    canvas.width = VIDEO_SIZE.width * VIDEO_SIZE.scale;
    canvas.height = VIDEO_SIZE.height * VIDEO_SIZE.scale;
    const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    const video = /** @type {PipVideo} */ (document.createElement('video'));
    video.muted = true;
    video.playsInline = true;
    video.srcObject = canvas.captureStream();
    video.addEventListener('enterpictureinpicture', () => dock.classList.add('floating'));
    video.addEventListener('leavepictureinpicture', () => close());

    const hint = manual
      ? 'Passe o mouse sobre o vídeo e clique no botão de Picture-in-Picture do navegador para soltar o painel.'
      : 'Se a janela não abriu, use o botão de Picture-in-Picture do navegador sobre o vídeo.';
    const dock = document.createElement('aside');
    dock.className = 'mini-dock';
    dock.setAttribute('aria-label', 'Mini painel');
    const text = document.createElement('p');
    text.textContent = hint;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button quiet small';
    button.textContent = 'Fechar';
    button.addEventListener('click', () => close());
    dock.append(video, text, button);
    parts = { canvas, ctx, video, dock };
    return parts;
  }

  /** @param {boolean} [force] */
  function draw(force = false) {
    if (phase === 'off' || !parts) return;
    const digest = digestMini(sessions, Date.now(), VIDEO_ROWS, ordering);
    if (!force && digest.signature === signature) return;
    signature = digest.signature;
    palette ??= readPalette();
    drawPanel(parts.ctx, digest, palette);
  }

  /** Starts the video before the click, so the click can float it right away (Safari wants that). */
  function prepare() {
    const { video, dock } = build();
    if (phase !== 'off') return;
    phase = 'prepared';
    dock.classList.add('floating');
    document.body.append(dock);
    draw(true);
    video.play().catch(() => {});
    // Nobody clicked: stop the hidden video.
    giveUp = setTimeout(() => phase === 'prepared' && stop(), 15_000);
  }

  async function open() {
    const { video, dock } = build();
    prepare();
    clearTimeout(giveUp);
    phase = 'open';
    dock.classList.toggle('floating', !manual);
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    scheme.addEventListener('change', refreshTheme);
    if (video.paused) await video.play().catch(() => {});
    if (!manual && video.requestPictureInPicture) {
      // Refused (no gesture left, or a policy): the dock stays on screen with the browser's own button.
      await video.requestPictureInPicture().catch(() => dock.classList.remove('floating'));
    }
    return true;
  }

  /** @returns {boolean} whether it was open */
  function stop() {
    if (!parts || phase === 'off') return false;
    const wasOpen = phase === 'open';
    phase = 'off';
    signature = '';
    clearTimeout(giveUp);
    themeWatch.disconnect();
    scheme.removeEventListener('change', refreshTheme);
    if (document.pictureInPictureElement === parts.video) document.exitPictureInPicture().catch(() => {});
    parts.video.pause();
    parts.dock.remove();
    return wasOpen;
  }

  function close() {
    if (stop()) onClosed();
  }

  return {
    prepare,
    open,
    close,
    isOpen: () => phase === 'open',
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
