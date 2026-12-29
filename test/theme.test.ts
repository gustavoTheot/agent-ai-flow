import assert from 'node:assert/strict';
import { test } from 'node:test';
import { choiceAfterClick } from '../web/js/lib/theme.js';

test('the button swaps the theme, and swapping back follows the system again', () => {
  assert.equal(choiceAfterClick('dark', 'dark'), 'light');
  assert.equal(choiceAfterClick('light', 'dark'), null);
  assert.equal(choiceAfterClick('light', 'light'), 'dark');
  assert.equal(choiceAfterClick('dark', 'light'), null);
});
