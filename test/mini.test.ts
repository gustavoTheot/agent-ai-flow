import assert from 'node:assert/strict';
import { test } from 'node:test';
import { digestMini, miniMode } from '../web/js/lib/mini.js';
import { DAY } from '../web/js/lib/now.js';
import { sessionView, work } from './fixtures.ts';

const NOW = 100 * DAY;

test('the mini panel lists who calls first, then who works, then who finished unseen', () => {
  const sessions = [
    sessionView('quiet', 'idle', { lastActivityAt: NOW }),
    sessionView('seen', 'unseen', { lastActivityAt: NOW, lastReply: 'Pronto' }),
    sessionView('busy', 'working', { activity: 'Rodando testes', work: work({ stage: 'testing' }) }),
    sessionView('asks', 'needs_you', { attention: { kind: 'question', text: 'Qual?', options: [], at: NOW } }),
  ];
  const digest = digestMini(sessions, NOW);
  assert.deepEqual(
    digest.rows.map((r) => r.id),
    ['asks', 'busy', 'seen'],
  );
  assert.deepEqual(digest.counts, { asking: 1, working: 1, unseen: 1, total: 4 });
  assert.equal(digest.tone, 'alert');
  assert.equal(digest.rows[0].detail, 'Perguntou: Qual?');
  assert.equal(digest.rows[0].statusLabel, 'Responder');
  assert.equal(digest.alertKeys.length, 1);
  assert.equal(digest.rows[1].stage, 'testing');
});

test('only what fits is listed, old calls are left out and equal states give equal signatures', () => {
  const old = sessionView('old', 'needs_you', { attention: { kind: 'error', text: 'x', options: [], at: 0 } });
  const busy = ['a', 'b', 'c'].map((id) => sessionView(id, 'working'));
  const digest = digestMini([old, ...busy], NOW, 2);
  assert.equal(digest.rows.length, 2);
  assert.equal(digest.hidden, 1);
  assert.equal(digest.counts.asking, 0);
  assert.equal(digest.tone, 'busy');
  assert.equal(digest.signature, digestMini([old, ...busy], NOW + 1000, 2).signature);
  assert.equal(digestMini([], NOW).tone, 'calm');
});

test('every browser gets a way to float the panel, the best it offers first', () => {
  const caps = (documentPip: boolean, videoPip: boolean, canvasStream: boolean) =>
    miniMode({ documentPip, videoPip, canvasStream });
  assert.equal(caps(true, true, true), 'document');
  assert.equal(caps(false, true, true), 'video');
  assert.equal(caps(false, false, true), 'video-manual');
  assert.equal(caps(false, false, false), 'popup');
});

test('in manual order the mini panel keeps the person priority first, then new sessions by urgency', () => {
  const sessions = [
    sessionView('asks', 'needs_you', { attention: { kind: 'question', text: 'Qual?', options: [], at: NOW } }),
    sessionView('busy', 'working', { activity: 'Editando' }),
    sessionView('seen', 'unseen', { lastActivityAt: NOW, lastReply: 'Pronto' }),
  ];
  const digest = digestMini(sessions, NOW, 5, { manual: true, order: ['seen', 'busy'] });
  assert.equal(digest.manual, true);
  assert.deepEqual(
    digest.rows.map((r) => r.id),
    ['seen', 'busy', 'asks'],
  );
});
