/* Every session's character standing at its stage: the whole picture without scrolling. */
import { icon } from '../art/icons.js';
import { sprite } from '../art/sprite.js';
import { h } from '../lib/dom.js';
import { STAGE_LABEL, STATE_LABEL } from '../lib/format.js';
import { currentStage, STAGES } from '../lib/work.js';

/** @import { SessionView } from '../../../server/types.ts' */

/**
 * @param {SessionView[]} sessions
 * @param {(id: string) => void} open
 */
export function overview(sessions, open) {
  return h(
    'section',
    { class: 'map', 'data-key': 'map', 'aria-label': 'Onde está cada sessão' },
    h(
      'ol',
      null,
      STAGES.map((id) => {
        const here = sessions.filter((s) => currentStage(s.work) === id);
        return h(
          'li',
          { class: `station at-${id}${here.length ? '' : ' vacant'}` },
          h(
            'div',
            { class: 'station-name' },
            h('span', { class: 'step-dot' }, icon(id)),
            h('span', null, STAGE_LABEL[id]),
            here.length > 0 && h('b', null, here.length),
          ),
          h(
            'div',
            { class: 'crowd' },
            here.map((s) =>
              h(
                'button',
                {
                  type: 'button',
                  class: `dude ${s.state}`,
                  'data-key': s.id,
                  title: `${s.title}: ${STATE_LABEL[s.state].toLowerCase()}`,
                  onclick: () => open(s.id),
                },
                sprite(s.id, { state: s.state, stage: id }),
                h('span', null, s.title),
              ),
            ),
          ),
        );
      }),
    ),
  );
}
