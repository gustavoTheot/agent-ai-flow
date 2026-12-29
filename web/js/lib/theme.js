/* Light or dark: the system's until the button says otherwise. */
import { h, svg } from './dom.js';

/** @typedef {'light' | 'dark'} Theme */

const KEY = 'torre:theme';

/* Twelve by twelve pixels, like the rest of the drawings. */
const ICONS = {
  light: [
    '.....##.....',
    '.#...##...#.',
    '..#......#..',
    '....####....',
    '...######...',
    '##.######.##',
    '##.######.##',
    '...######...',
    '....####....',
    '..#......#..',
    '.#...##...#.',
    '.....##.....',
  ],
  dark: [
    '....####....',
    '..####......',
    '.####.......',
    '.###........',
    '####........',
    '####........',
    '####........',
    '#####.......',
    '.#####....#.',
    '.##########.',
    '..########..',
    '....####....',
  ],
};

/**
 * What to remember after a click. Choosing the system's own theme goes back to following it.
 * @param {Theme} shown
 * @param {Theme} system
 * @returns {Theme | null}
 */
export function choiceAfterClick(shown, system) {
  const next = shown === 'dark' ? 'light' : 'dark';
  return next === system ? null : next;
}

/** @param {string[]} rows */
const pixels = (rows) =>
  svg(
    'svg',
    { viewBox: '0 0 12 12', 'shape-rendering': 'crispEdges', 'aria-hidden': 'true', focusable: 'false' },
    svg('path', {
      fill: 'currentColor',
      d: rows
        .flatMap((row, y) => [...row.matchAll(/#+/g)].map((m) => `M${m.index} ${y}h${m[0].length}v1h-${m[0].length}z`))
        .join(''),
    }),
  );

/** @param {HTMLElement} button shows the theme a click would give */
export function themeToggle(button) {
  const root = document.documentElement;
  const media = matchMedia('(prefers-color-scheme: dark)');
  const system = () => (media.matches ? 'dark' : 'light');
  const shown = () => /** @type {Theme} */ (root.dataset.theme || system());

  const draw = () => {
    const other = shown() === 'dark' ? 'light' : 'dark';
    const label = other === 'light' ? 'Usar tema claro' : 'Usar tema escuro';
    button.replaceChildren(pixels(ICONS[other]), h('span', { class: 'visually-hidden' }, label));
    button.title = label;
  };
  button.addEventListener('click', () => {
    const choice = choiceAfterClick(shown(), system());
    if (choice) localStorage.setItem(KEY, choice);
    else localStorage.removeItem(KEY);
    root.dataset.theme = choice ?? '';
    draw();
  });
  media.addEventListener('change', draw);
  draw();
}
