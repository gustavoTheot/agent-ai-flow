/* A request sent to a Claude Code session in the background, with `claude -p --resume`. */
import type { SendMode } from '../../types.ts';
import type { SendSupport } from '../agent.ts';
import type { Json } from '../shared/json.ts';
import { terminalId } from './catalog.ts';

const SESSION_MARKERS =
  /^(CLAUDECODE|CLAUDE_CODE_(ENTRYPOINT|SESSION_ID|CHILD_SESSION|SSE_PORT|MESSAGING_SOCKET.*)|CLAUDE_AGENT_SDK_VERSION)$/;
const LOGGED_OUT = '\nO claude do terminal está sem login. Rode "claude auth login" e envie de novo.\n';

export function sendArgs(cliSessionId: string, mode: SendMode, fork: boolean): string[] {
  return [
    '-p',
    '--resume',
    cliSessionId,
    ...(fork ? ['--fork-session'] : []),
    '--permission-mode',
    mode,
    // Nobody is there to answer a prompt, so anything that would ask is denied.
    '--permission-prompts',
    'none',
    '--output-format',
    'stream-json',
    '--verbose',
  ];
}

export const claudeSend: SendSupport = {
  command: (ref, { mode, fork }) => ({
    program: process.env.TORRE_CLAUDE_BIN || 'claude',
    args: sendArgs(ref.nativeId, mode, fork),
    env: Object.fromEntries(Object.entries(process.env).filter(([name]) => !SESSION_MARKERS.test(name))),
  }),

  read(line) {
    let message: Json;
    try {
      message = JSON.parse(line);
    } catch {
      return {};
    }
    if (message.type === 'system' && message.subtype === 'init') return { sessionId: terminalId(message.session_id) };
    if (message.type === 'assistant') {
      const blocks: Json[] = message.message?.content ?? [];
      const text = blocks
        .map((b) => (b.type === 'text' ? `${b.text}\n` : b.type === 'tool_use' ? `→ ${b.name}\n` : ''))
        .join('');
      return { text };
    }
    if (message.type === 'result' && message.is_error) {
      // The desktop app and the command line keep separate sign-ins.
      const loggedOut = /authenticat|not logged in|\/login/i.test(String(message.result));
      return { failed: true, text: loggedOut ? LOGGED_OUT : undefined };
    }
    return {};
  },
};
