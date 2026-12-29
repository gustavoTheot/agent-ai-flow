/** @import { Attention, SessionState, Stage, TestKind, TestResult, WorkSummary } from '../../../server/types.ts' */

/** @type {Record<Stage, string>} */
export const STAGE_LABEL = {
  planning: 'Plano',
  investigation: 'Investigação',
  reproduction: 'Reprodução',
  development: 'Código',
  testing: 'Testes',
  delivery: 'PR',
  done: 'Done',
};

/** @type {Record<string, string>} */
export const TEST_LABEL = {
  types: 'Tipos',
  lint: 'Lint',
  unit: 'Unitário',
  build: 'Build',
  browser: 'Navegador',
};

/**
 * The steps a piece of work was tested in: the common ones in their order, then the team's own.
 * @param {WorkSummary['tests']} tests
 */
export function testEntries(tests) {
  const own = Object.keys(tests).filter((kind) => !(kind in TEST_LABEL));
  return [...Object.keys(TEST_LABEL), ...own].flatMap((kind) => {
    const t = tests[kind];
    return t ? [{ label: TEST_LABEL[kind] ?? t.label ?? kind, t }] : [];
  });
}

/** @type {Record<TestResult, string>} */
export const RESULT_LABEL = { passed: 'passou', failed: 'falhou', running: 'rodando', ran: 'rodou' };
/** @type {Record<TestResult, string>} */
export const RESULT_MARK = { passed: '✓', failed: '✕', running: '…', ran: '•' };
/** @type {Record<Attention['kind'], string>} */
export const ATTENTION_LABEL = {
  question: 'Perguntou',
  plan: 'Plano para aprovar',
  decision: 'Decisão sua',
  blocked: 'Bloqueada',
  error: 'Erro',
  permission: 'Permissão',
};
/** @type {Record<SessionState, string>} */
export const STATE_LABEL = {
  needs_you: 'Precisa de você',
  error: 'Com erro',
  working: 'Trabalhando',
  unseen: 'Terminou, você não viu',
  idle: 'Parada',
};
/** @type {Record<NonNullable<WorkSummary['reproduction']>, string>} */
export const REPRODUCTION_LABEL = {
  attempted: 'Tentou reproduzir',
  reproduced: 'Erro reproduzido',
  not_reproduced: 'Não conseguiu reproduzir',
};

const clock = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const date = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' });

/** @param {number} at */
export const time = (at) => (at ? clock.format(at) : '');

/** @param {number} at */
export function day(at) {
  const start = (/** @type {number} */ d) => new Date(d).setHours(0, 0, 0, 0);
  const days = Math.round((start(Date.now()) - start(at)) / 86_400_000);
  if (days === 0) return 'Hoje';
  if (days === 1) return 'Ontem';
  return date.format(at);
}

/** @param {number} at */
export const stamp = (at) => (at ? (day(at) === 'Hoje' ? time(at) : `${day(at)}, ${time(at)}`) : '');

/** @param {number} at */
export function ago(at) {
  if (!at) return '';
  const minutes = Math.round((Date.now() - at) / 60_000);
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'há 1 dia' : `há ${days} dias`;
}

/**
 * @param {number} n
 * @param {string} one
 * @param {string} many
 */
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
