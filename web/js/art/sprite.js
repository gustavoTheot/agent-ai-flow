/* Draws the character of one session. */
import { svg } from '../lib/dom.js';
import {
  ARM_DOWN,
  ARM_HOLD,
  ARM_SIDE,
  ARM_UP,
  BADGES,
  CONFETTI,
  DOTS,
  FACES,
  HAND_HOLD,
  HAND_SIDE,
  HEAD,
  IN_FRONT,
  mirror,
  PROPS,
  TORSO,
  WAVE_A,
  WAVE_B,
} from './grids.js';
import { faceFor, looks, pathsOf } from './looks.js';

/** @import { Piece } from './grids.js' */
/** @typedef {(cls: string, ...pieces: Piece[]) => SVGElement} Paint */

/**
 * @param {Record<string, string>} colors
 * @returns {Paint} draws one layer of the character with its colors
 */
const painter =
  (colors) =>
  (cls, ...pieces) =>
    svg(
      'g',
      { class: cls },
      // "z" has no fixed color: the style sheet picks one that reads in both themes.
      [...pathsOf(pieces)].map(([letter, d]) =>
        svg('path', letter === 'z' ? { d, class: 'z' } : { d, fill: colors[letter] }),
      ),
    );

/**
 * The whole body, dressed by stage and state: what it holds says the stage, the face and the badge say the state.
 * @param {Paint} art
 * @param {Piece} hair
 * @param {string} state
 * @param {string | null} stage
 */
function body(art, hair, state, stage) {
  const inFront = IN_FRONT.has(stage ?? '');
  const waving = state === 'needs_you';
  const cheering = stage === 'done';
  const held = Boolean(stage) && !inFront && !cheering;
  const rightArm = cheering ? ARM_UP : inFront ? ARM_SIDE : held ? ARM_HOLD : ARM_DOWN;
  const leftArm = mirror(cheering ? ARM_UP : inFront ? ARM_SIDE : ARM_DOWN);

  return svg(
    'g',
    { class: 'figure' },
    art('torso', TORSO),
    art('skin', HEAD),
    art('hair', hair),
    art('face', ...FACES[faceFor(state, stage)]),
    art('arm', rightArm),
    waving ? [art('wave-a', WAVE_A), art('wave-b', WAVE_B)] : art('arm', leftArm),
    // The trophy is in the left hand, so a waving hand leaves it out.
    stage && !(cheering && waving) && art('prop', ...PROPS[stage]),
    cheering && art('confetti', ...CONFETTI),
    inFront && art('hand right', HAND_SIDE),
    inFront && !waving && art('hand', mirror(HAND_SIDE)),
    held && art('hand right', HAND_HOLD),
  );
}

/**
 * The mark beside the head.
 * @param {Paint} art
 * @param {string} state
 * @param {string | null} stage
 */
function badge(art, state, stage) {
  const mark = state === 'idle' && stage === 'done' ? null : BADGES[state];
  return (
    mark &&
    svg(
      'g',
      { class: 'badge' },
      art('mark', ...mark),
      state === 'working' && DOTS.map((dot, i) => art(`dot d${i + 1}`, dot)),
    )
  );
}

/**
 * The character of one session. It is decoration for the eye: the text says the same. With `head` only the
 * face is drawn, for small places.
 * @param {string} id
 * @param {{ state?: string, stage?: string | null, head?: boolean }} [options]
 */
export function sprite(id, { state = 'idle', stage = null, head = false } = {}) {
  const { colors, hair } = looks(id);
  const art = painter(colors);
  const layers = head
    ? [art('skin', HEAD), art('hair', hair), art('face', ...FACES[faceFor(state, stage)])]
    : [
        svg('path', { class: 'shadow', d: 'M6 24h12v1h1v1H5v-1h1z' }),
        body(art, hair, state, stage),
        badge(art, state, stage),
      ];
  return svg(
    'svg',
    {
      class: `sprite s-${state}${head ? ' head' : ''}`,
      viewBox: head ? '4 1 16 14' : '0 0 24 26',
      'shape-rendering': 'crispEdges',
      'aria-hidden': 'true',
      focusable: 'false',
    },
    layers,
  );
}
