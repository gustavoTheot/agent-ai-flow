/* Which colors and face a character gets, and how its pixels become shapes. No DOM here, so it is tested
   without a browser. */
import { COLORS, HAIR_STYLES, HAIRS, SHIRTS, SKINS } from './grids.js';

/** @import { Piece } from './grids.js' */

/**
 * A session keeps its looks, so you learn to recognise its character.
 * @param {string} id
 */
export function looks(id) {
  let hash = 2166136261;
  for (const char of id) hash = Math.imul(hash ^ /** @type {number} */ (char.codePointAt(0)), 16777619) >>> 0;
  const [c, C, L] = SHIRTS[hash % SHIRTS.length];
  const [h, H, l] = HAIRS[(hash >>> 8) % HAIRS.length];
  const [s, S] = SKINS[(hash >>> 16) % SKINS.length];
  return { colors: { ...COLORS, c, C, L, h, H, l, s, S }, hair: HAIR_STYLES[(hash >>> 24) % HAIR_STYLES.length] };
}

/**
 * @param {string} state
 * @param {string | null} stage
 */
export function faceFor(state, stage) {
  if (state === 'plain') return 'calm';
  if (state === 'needs_you') return 'worried';
  if (state === 'error') return 'broken';
  if (state === 'working') return 'focused';
  if (state === 'unseen' || stage === 'done') return 'happy';
  return 'sleepy';
}

/**
 * One path per color, each run of equal pixels as one rectangle.
 * @param {Piece[]} pieces
 * @returns {Map<string, string>} the path data of each letter
 */
export function pathsOf(pieces) {
  const runs = new Map();
  for (const [x0, y0, rows] of pieces) {
    rows.forEach((row, y) => {
      for (let x = 0, end = 1; x < row.length; x = end) {
        const letter = row[x];
        for (end = x + 1; row[end] === letter; end++);
        if (letter !== '.') runs.set(letter, `${runs.get(letter) ?? ''}M${x0 + x} ${y0 + y}h${end - x}v1h${x - end}z`);
      }
    });
  }
  return runs;
}
