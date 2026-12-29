/* Small pixel-crisp SVG icons for stages, timeline beats and controls. */
import { svg } from '../lib/dom.js';

/** @type {Record<string, string>} */
const PATHS = {
  planning: 'M5 2h6v1h2v11H3V3h2V2zm1 1v1h4V3H6zM5 6v1h6V6H5zm0 3v1h6V9H5zm0 3v1h4v-1H5z',
  investigation:
    'M6 2a4 4 0 1 0 2.5 7.1l3.7 3.7 1.1-1.1-3.7-3.7A4 4 0 0 0 6 2zm0 1.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z',
  development: 'M5.5 4L1.5 8l4 4 1.1-1.1L3.7 8l2.9-2.9L5.5 4zm5 0l-1.1 1.1L12.3 8l-2.9 2.9 1.1 1.1 4-4-4-4z',
  testing:
    'M6 2v4.2L2.8 12A1.5 1.5 0 0 0 4.1 14h7.8a1.5 1.5 0 0 0 1.3-2L10 6.2V2h1V1H5v1h1zm1.5 0h1v4.6l2.5 4.4H5l2.5-4.4V2z',
  delivery:
    'M2 4l6-2 6 2v8l-6 2-6-2V4zm6-.5L4 4.8l4 1.3 4-1.3-4-1.3zM3.5 6.2v4.7l3.8 1.3V7.5L3.5 6.2zm9 0L8.7 7.5v4.7l3.8-1.3V6.2z',
  done: 'M6.5 12.2L2.8 8.5l1.1-1.1 2.6 2.6 5.6-5.6 1.1 1.1-6.7 6.7z',
  chat: 'M2 3h12v8H6l-3 2.5V11H2V3zm1.5 1.5v5H4.5v1.3L6 9.5h6.5v-5h-9z',
  question:
    'M8 2a3 3 0 0 0-3 3h1.5a1.5 1.5 0 1 1 2.6 1c-.6.6-1.8 1.1-1.8 2.5v.5h1.5v-.4c0-.9.9-1.2 1.6-1.9A3 3 0 0 0 8 2zm-.8 9v2h1.6v-2H7.2z',
  ticket: 'M2 4h12v3a1 1 0 0 0 0 2v3H2V9a1 1 0 0 0 0-2V4zm2 2v4h8V6H4z',
  alert: 'M7.2 2h1.6v7H7.2V2zm0 9h1.6v2H7.2v-2z',
  close: 'M4.2 3.1L8 6.9l3.8-3.8 1.1 1.1L9.1 8l3.8 3.8-1.1 1.1L8 9.1l-3.8 3.8-1.1-1.1L6.9 8 3.1 4.2l1.1-1.1z',
};

/**
 * @param {string} name
 * @returns {SVGElement}
 */
export function icon(name) {
  return svg(
    'svg',
    {
      class: `icon i-${name}`,
      viewBox: '0 0 16 16',
      'aria-hidden': 'true',
      focusable: 'false',
    },
    svg('path', { d: PATHS[name] ?? PATHS.development, fill: 'currentColor' }),
  );
}
