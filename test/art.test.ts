/* The characters are text, so a typo would only show as a hole in the drawing. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as grids from '../web/js/art/grids.js';
import { looks, pathsOf } from '../web/js/art/looks.js';

const pieces: grids.Piece[] = [
  grids.HEAD,
  grids.TORSO,
  grids.ARM_DOWN,
  grids.ARM_HOLD,
  grids.ARM_SIDE,
  grids.ARM_UP,
  grids.HAND_SIDE,
  grids.HAND_HOLD,
  grids.WAVE_A,
  grids.WAVE_B,
  ...grids.HAIR_STYLES,
  ...grids.CONFETTI,
  ...grids.DOTS,
  ...Object.values(grids.FACES).flat(),
  ...Object.values(grids.PROPS).flat(),
  ...Object.values(grids.BADGES).flat(),
];

test('every drawing is a rectangle inside the canvas, painted with known colors', () => {
  const { colors } = looks('any');
  for (const [x, y, rows] of pieces) {
    const where = JSON.stringify(rows);
    assert.equal(new Set(rows.map((row) => row.length)).size, 1, where);
    assert.ok(x >= 0 && y >= 0 && x + rows[0].length <= 24 && y + rows.length <= 26, where);
    // "z" is painted by the style sheet.
    for (const letter of rows.join('')) assert.ok(letter === '.' || letter === 'z' || letter in colors, letter);
  }
});

test('a session always gets the same character', () => {
  assert.deepEqual(looks('cli:abc'), looks('cli:abc'));
});

test('equal pixels in a row become one rectangle', () => {
  assert.deepEqual([...pathsOf([[1, 2, ['aa.a']]])], [['a', 'M1 2h2v1h-2zM4 2h1v1h-1z']]);
});
