/* History as a vertical timeline: each stretch of one session's work hangs under its character. */
import { icon } from '../art/icons.js';
import { sprite } from '../art/sprite.js';
import { h, link } from '../lib/dom.js';
import { day, time } from '../lib/format.js';

/** @import { EvType, SessionView, TimelineItem } from '../../../server/types.ts' */
/** @import { ViewContext } from './context.js' */

/** @type {Partial<Record<EvType, string>>} */
const EVENT_ICON = {
  prompt: 'chat',
  reply: 'chat',
  question: 'question',
  plan: 'planning',
  read: 'investigation',
  probe: 'investigation',
  browser: 'investigation',
  edit: 'development',
  command: 'development',
  agent: 'development',
  test: 'testing',
  commit: 'delivery',
  push: 'delivery',
  pr: 'delivery',
  merge: 'delivery',
  jira_create: 'ticket',
  jira_update: 'ticket',
  jira_status: 'ticket',
  jira_seen: 'ticket',
  error: 'alert',
  interrupt: 'alert',
  wrapup: 'done',
};

/**
 * Splits a day into stretches of consecutive events of the same session.
 * @param {TimelineItem[]} items
 */
function chapters(items) {
  /** @type {TimelineItem[][]} */
  const all = [];
  for (const item of items) {
    const open = all.at(-1);
    if (open?.[0].sessionId === item.sessionId) open.push(item);
    else all.push([item]);
  }
  return all;
}

/** @param {TimelineItem} item */
const beat = (item) =>
  h(
    'li',
    { class: `beat t-${item.type} ${item.result ?? ''}` },
    h('span', { class: 'beat-dot' }, icon(EVENT_ICON[item.type] ?? 'development')),
    h('time', null, time(item.at)),
    h('span', { class: 'text' }, item.url ? link(item.url, item.text) : item.text),
  );

/**
 * @param {TimelineItem[]} items
 * @param {SessionView[]} sessions
 * @param {ViewContext} ctx
 */
export function timelineView(items, sessions, ctx) {
  const titles = new Map(sessions.map((s) => [s.id, s.title]));
  const days = Map.groupBy(
    items.filter((i) => titles.has(i.sessionId)),
    (i) => day(i.at),
  );
  if (!days.size) return [h('h1', null, 'Nada registrado ainda')];

  const chapter = (/** @type {TimelineItem[]} */ list) => {
    const { sessionId } = list[0];
    return h(
      'li',
      { class: 'chapter' },
      h(
        'button',
        { type: 'button', class: 'chapter-who', onclick: () => ctx.open(sessionId) },
        sprite(sessionId, { state: 'plain' }),
        h('span', null, titles.get(sessionId)),
      ),
      h('ol', { class: 'beats' }, list.map(beat)),
    );
  };

  return [
    h('h1', null, 'O que aconteceu'),
    [...days].map(([label, list]) =>
      h('section', { class: 'group' }, h('h2', null, label), h('ol', { class: 'feed' }, chapters(list).map(chapter))),
    ),
  ];
}
