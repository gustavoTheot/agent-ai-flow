/* The box to answer a session or ask it for something. One field until it is used; the buttons show up
   when there is something to send. */
import { act, api, toast } from '../lib/api.js';
import { h } from '../lib/dom.js';
import { copy, openSession, sessionUrl } from '../lib/sessions.js';

/** @import { SessionView } from '../../../server/types.ts' */

/**
 * @param {string} sessionId
 * @param {string | null | undefined} draft
 * @param {() => SessionView | undefined} session the session as it is now
 */
export function composeBox(sessionId, draft, session) {
  // What can be done with the request depends on the agent of the session.
  const agent = session()?.agent;
  const input = h('textarea', { rows: '1', placeholder: 'Responder ou pedir algo', 'aria-label': 'Pedido' });
  input.value = draft ?? '';
  const mode = h(
    'select',
    { 'aria-label': 'O que o envio em segundo plano pode fazer' },
    h('option', { value: 'plan' }, 'Só analisar, sem alterar nada'),
    h('option', { value: 'acceptEdits' }, 'Pode editar arquivos'),
    h('option', { value: 'auto' }, 'Modo automático'),
  );
  const missing = () => {
    if (input.value.trim()) return false;
    toast('Escreva o pedido primeiro');
    input.focus();
    return true;
  };

  const copyAndOpen = async () => {
    const written = input.value.trim();
    if (!agent?.open) {
      if (!missing()) await copy(input.value, 'Texto copiado. Cole na sessão do agente.');
      return;
    }
    if (written) await copy(input.value, 'Texto copiado. Cole na sessão que abriu.');
    openSession(sessionId, !written);
  };

  const openAsNew = () => {
    const target = session();
    if (missing() || !target) return;
    act(
      () =>
        api('/api/new-session', {
          method: 'POST',
          body: { agent: target.agent.id, projectId: target.projectId, prompt: input.value },
        }),
      'Sessão nova aberta com o texto preenchido',
    );
  };

  const sendInBackground = async (/** @type {HTMLButtonElement} */ button) => {
    if (missing()) return;
    button.disabled = true;
    const sent = await act(
      () => api(`${sessionUrl(sessionId)}/send`, { method: 'POST', body: { prompt: input.value, mode: mode.value } }),
      (r) => (r.forked ? 'Enviado em um fork, porque a sessão está aberta' : 'Enviado em segundo plano'),
    );
    button.disabled = false;
    if (sent) input.value = '';
  };

  const newSessionRow = () =>
    h(
      'div',
      { class: 'row' },
      h('button', { type: 'button', class: 'button quiet', onclick: openAsNew }, 'Abrir como sessão nova'),
    );
  const backgroundRows = () => [
    h(
      'div',
      { class: 'row' },
      h(
        'button',
        { type: 'button', class: 'button quiet', onclick: (e) => sendInBackground(e.currentTarget) },
        'Enviar em segundo plano',
      ),
      mode,
    ),
    h(
      'p',
      null,
      'O envio em segundo plano não pergunta permissão: o que precisaria de aprovação é negado. Se a sessão estiver aberta, ele roda em um fork.',
    ),
  ];

  return h(
    'section',
    { class: 'compose' },
    input,
    h(
      'div',
      { class: 'compose-actions' },
      h(
        'button',
        { type: 'button', class: 'button', onclick: copyAndOpen },
        agent?.open ? agent.open.replace('Abrir', 'Copiar e abrir') : 'Copiar pedido',
      ),
      (agent?.newSession || agent?.send) &&
        h(
          'details',
          null,
          h('summary', null, 'Outras formas de enviar'),
          agent.newSession && newSessionRow(),
          agent.send && backgroundRows(),
        ),
    ),
  );
}
