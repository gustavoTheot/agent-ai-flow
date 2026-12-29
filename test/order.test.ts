import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isFinished, merge } from '../web/js/lib/order.js';

test('a new order on screen keeps hidden cards where they were', () => {
  assert.deepEqual(merge(['x', 'hidden', 'y'], ['y', 'x']), ['y', 'hidden', 'x']);
  assert.deepEqual(merge(['x'], ['a', 'x', 'b']), ['a', 'x', 'b']);
  assert.deepEqual(merge([], ['a', 'b']), ['a', 'b']);
});

test('finished work goes to the end only while it asks nothing and does nothing', () => {
  assert.equal(isFinished('done', 'idle'), true);
  assert.equal(isFinished('done', 'unseen'), true);
  for (const state of ['needs_you', 'error', 'working']) assert.equal(isFinished('done', state), false, state);
  assert.equal(isFinished('testing', 'idle'), false);
});
