import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SessionView } from '../server/types.ts';
import { arrangeNow, DAY } from '../web/js/lib/now.js';
import { sessionView, work } from './fixtures.ts';

const NOW = 100 * DAY;
const ago = (days: number) => ({ lastActivityAt: NOW - days * DAY });
const ids = (list: SessionView[]) => list.map((s) => s.id);
const byUrgency = { manual: false, order: [] };

test('who is waiting comes first and the headline counts them', () => {
  const sessions = [
    sessionView('quiet', 'idle', ago(1)),
    sessionView('seen', 'unseen', ago(1)),
    sessionView('busy', 'working', ago(0)),
    sessionView('asks', 'needs_you', ago(1)),
  ];
  const view = arrangeNow(sessions, byUrgency, NOW);
  assert.deepEqual(ids(view.main), ['asks', 'busy', 'seen', 'quiet']);
  assert.equal(view.headline, '1 sessão espera você, 1 trabalhando e 1 terminou sem você ver');
  assert.equal(arrangeNow([], byUrgency, NOW).headline, 'Nenhuma sessão espera você');
});

test('old pendencies and quiet sessions are folded away, working ones never', () => {
  const sessions = [
    sessionView('forgotten', 'needs_you', ago(4)),
    sessionView('dormant', 'idle', ago(8)),
    sessionView('long-job', 'working', ago(9)),
    sessionView('recent', 'error', ago(2)),
  ];
  const view = arrangeNow(sessions, byUrgency, NOW);
  assert.deepEqual(ids(view.main), ['recent', 'long-job']);
  assert.deepEqual(ids(view.old), ['forgotten']);
  assert.deepEqual(ids(view.dormant), ['dormant']);
});

test('in my order what I placed comes first and is never folded', () => {
  const sessions = [sessionView('asks', 'needs_you', ago(1)), sessionView('dormant', 'idle', ago(30))];
  const view = arrangeNow(sessions, { manual: true, order: ['dormant', 'gone'] }, NOW);
  assert.deepEqual(ids(view.main), ['dormant', 'asks']);
  assert.deepEqual(ids(view.dormant), []);
});

test('merged work goes to a list of its own, unless it still calls', () => {
  const merged = work({ merged: true });
  const sessions = [
    sessionView('delivered', 'idle', { ...ago(1), work: merged }),
    sessionView('still-asking', 'needs_you', { ...ago(1), work: merged }),
  ];
  const view = arrangeNow(sessions, byUrgency, NOW);
  assert.deepEqual(ids(view.running), ['still-asking']);
  assert.deepEqual(ids(view.closed), ['delivered']);
});
