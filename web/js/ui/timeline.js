/* Six stations joined by a line: how far one piece of work has walked. */
import { icon } from '../art/icons.js';
import { h, link } from '../lib/dom.js';
import { STAGE_LABEL, stamp } from '../lib/format.js';
import { currentStage, failedText, passedText, reachedStations, STAGES, shortPr, tally } from '../lib/work.js';

/** @import { WorkSummary } from '../../../server/types.ts' */
/** @import { Station } from '../lib/work.js' */

const REPRODUCTION_SHORT = {
  attempted: 'tentou reproduzir',
  reproduced: 'erro reproduzido',
  not_reproduced: 'não reproduziu',
};

/**
 * The one fact worth showing under a station: what a person would ask about it.
 * @param {Station} id
 * @param {WorkSummary} work
 */
function stageFact(id, work) {
  if (id === 'investigation') return work.reproduction ? REPRODUCTION_SHORT[work.reproduction] : null;
  if (id === 'testing') {
    const { running, failed, passed } = tally(work.tests);
    if (running) return 'rodando';
    if (failed) return failedText(failed);
    return passed ? passedText(passed) : null;
  }
  if (id === 'delivery' && work.prs.length) {
    const pr = work.prs[work.prs.length - 1];
    const more = work.prs.length - 1;
    return [link(pr.url, shortPr(pr.label, 'PR')), more > 0 && h('span', null, ` +${more}`)];
  }
  return id === 'done' && work.merged ? 'merge feito' : null;
}

/**
 * The line is colored up to where the work is; `character` stands there.
 * @param {WorkSummary} work
 * @param {Element | null} [character]
 */
export function timeline(work, character = null) {
  const current = currentStage(work);
  const at = current ? STAGES.indexOf(current) : -1;
  const reached = reachedStations(work);
  const failing = tally(work.tests).failed > 0;

  return h(
    'ol',
    {
      class: character ? 'timeline with-sprite' : 'timeline',
      'aria-label': current ? `Etapa atual: ${STAGE_LABEL[current]}` : 'Sem etapa ainda',
    },
    STAGES.map((id, i) => {
      const state = i === at ? 'current' : reached.has(id) ? 'reached' : 'ahead';
      const proof = work.reached[id] ?? (id === 'investigation' ? work.reached.reproduction : undefined);
      const fact = stageFact(id, work) ?? (state !== 'ahead' && proof ? stamp(proof.at) : null);
      return h(
        'li',
        {
          class: `step ${state}${i <= at ? ' walked' : ''} at-${id}${id === 'testing' && failing ? ' alarm' : ''}`,
          title: proof?.text,
        },
        character && h('span', { class: 'step-sprite' }, i === Math.max(at, 0) ? character : null),
        h('span', { class: 'step-dot' }, icon(id)),
        h('span', { class: 'step-name' }, id === 'investigation' && work.reproduction ? 'Reprodução' : STAGE_LABEL[id]),
        h(
          'span',
          { class: 'visually-hidden' },
          { current: ', etapa atual', reached: ', feito', ahead: ', ainda não' }[state],
        ),
        h('span', { class: 'step-fact' }, fact),
      );
    }),
  );
}
