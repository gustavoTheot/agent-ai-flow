/*
 * Antigravity writes one JSON line per step of a conversation. The shape comes from what its own programs say
 * about the file, and is not yet checked against a real conversation, so anything unexpected is passed over.
 */
import path from 'node:path';
import type { Json } from '../shared/json.ts';
import type { LineParser } from '../shared/jsonl-reader.ts';
import { Transcript } from '../shared/transcript.ts';

const EXIT_CODE = /exit(?:ed with)? (?:code|status)[:\s]+(\d+)/i;
const EDITS = new Set([
  'write_to_file',
  'write_file',
  'replace_file_content',
  'multi_replace_file_content',
  'edit_file',
]);
/** Which calls a step carries the outcome of. */
const OUTCOME_OF: Record<string, string> = {
  RUN_COMMAND: 'command',
  CODE_ACTION: 'edit',
  MCP_TOOL: 'mcp',
  ASK_QUESTION: 'question',
};
const JIRA_TOOL = /^mcp_.*?_((?:get|edit|create|transition|addOrEdit)Jira\w+)$/;

/** Arguments may arrive as JSON inside a string. */
export function decoded(value: unknown): unknown {
  if (typeof value !== 'string' || !/^["[{]/.test(value)) return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

export const isRequest = (step: Json): boolean => step.type === 'USER_INPUT' && step.source === 'USER_EXPLICIT';

/** What the person typed, without the blocks of context around it. */
export function requestOf(content: string): string {
  const typed = content.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/)?.[1];
  return (typed ?? content.replace(/<([A-Z_]+)>[\s\S]*?<\/\1>/g, ' ')).trim();
}

export const argumentsOf = (call: Json): Json =>
  Object.fromEntries(
    Object.entries((decoded(call.args ?? call.arguments) ?? {}) as Json).map(([k, v]) => [k, decoded(v)]),
  );

export class AntigravityParser extends Transcript implements LineParser {
  private readonly prefix: string;
  private count = 0;
  /** Calls whose outcome comes in a later step; the log gives no id to match them by. */
  private waiting: { ids: string[]; kind: string }[] = [];

  constructor(options: { file: string; subagent: boolean }) {
    super(options);
    // <data>/brain/<conversation>/.system_generated/logs/<file>
    this.prefix = `antigravity:${path.basename(path.resolve(options.file, '../../..'))}`;
  }

  line(raw: string): void {
    let step: Json;
    try {
      step = JSON.parse(raw);
    } catch {
      return;
    }
    const at = Date.parse(step.created_at ?? '') || 0;
    const text = String(step.content ?? '');
    if (step.type === 'USER_INPUT' || step.type === 'PLANNER_RESPONSE') {
      this.answered(at);
      this.waiting = [];
      if (isRequest(step)) this.prompt(this.id(), at, requestOf(text));
      if (step.type === 'USER_INPUT') return;
      this.reply(this.id(), at, text);
      for (const call of step.tool_calls ?? []) this.tool(call, at);
    } else if (step.type === 'ERROR_MESSAGE') this.failure(this.id(), at, text || 'Erro no Antigravity');
    else this.outcome(step, at, text);
  }

  private tool(call: Json, at: number): void {
    const name = String(call.name ?? '');
    const args = argumentsOf(call);
    const invoke = (
      tool: string,
      input: Json,
      kind?: string,
      confirm?: { text: string; status: 'permission' | 'plan' },
    ) => {
      const id = this.id();
      this.toolCall(id, at, tool, input);
      const ids = [id];
      if (confirm) {
        const confirmId = this.id();
        this.toolCall(confirmId, at, 'AskUserQuestion', {
          questions: [{ question: confirm.text }],
          status: confirm.status,
        });
        ids.push(confirmId);
      }
      if (kind) this.waiting.push({ ids, kind });
    };
    const file = { file_path: args.TargetFile ?? args.AbsolutePath ?? args.Path };
    if (name === 'run_command') {
      const needsConfirm = String(args.BypassSandbox) === 'true';
      const label = String(args.toolSummary ?? args.CommandLine ?? 'executar comando');
      invoke(
        'Bash',
        { command: args.CommandLine, description: args.toolSummary },
        'command',
        needsConfirm ? { text: `Confirmar comando: ${label}`, status: 'permission' } : undefined,
      );
    } else if (EDITS.has(name)) {
      const meta = args.ArtifactMetadata as Json | undefined;
      const needsFeedback = meta && String(meta.RequestFeedback) === 'true';
      invoke(
        'Edit',
        file,
        'edit',
        needsFeedback ? { text: 'Plano aguardando sua aprovação', status: 'plan' } : undefined,
      );
    } else if (name === 'view_file' || name === 'read_file') invoke('Read', file, 'generic');
    else if (name === 'grep_search') invoke('Grep', { pattern: args.Query }, 'generic');
    else if (name === 'list_dir' || name === 'find_by_name') invoke('Glob', { pattern: args.Pattern }, 'generic');
    else if (name === 'browser_subagent') invoke('browser:navigate', args, 'generic');
    else if (name === 'invoke_subagent') {
      invoke('Agent', { description: args.TaskName ?? args.Task ?? args.Prompt }, 'generic');
    } else if (name === 'ask_question') {
      const questions = (Array.isArray(args.questions) ? args.questions : [args]).map((q: Json) => ({
        question: q.question ?? '',
        options: (q.options ?? []).map((o: unknown) => ({ label: typeof o === 'string' ? o : (o as Json).label })),
      }));
      invoke('AskUserQuestion', { questions }, 'question');
    } else if (name === 'notify_user' && String(args.BlockedOnUser) === 'true') {
      invoke('AskUserQuestion', { questions: [{ question: args.Message }] }, 'notice');
    } else if (name === 'ask_custom_permission') {
      const grant = String(args.Grant ?? 'Ação solicitada');
      invoke(
        'AskUserQuestion',
        { questions: [{ question: `Confirmar permissão: ${grant}` }], status: 'permission' },
        'question',
      );
    } else if (name === 'update_steps' && Array.isArray(args.steps)) {
      const todos = args.steps.map((s: Json) => ({
        content: String(s.title ?? ''),
        status: s.status === 'done' ? 'completed' : s.status === 'in_progress' ? 'in_progress' : 'pending',
      }));
      invoke('TodoWrite', { todos }, 'noop');
    } else if (name === 'update_focus') {
      this.waiting.push({ ids: [], kind: 'noop' });
    } else invoke(name.match(JIRA_TOOL)?.[1] ?? name, args, 'mcp');
  }

  private outcome(step: Json, at: number, output: string): void {
    if (step.status !== 'DONE' && step.status !== 'ERROR' && step.status !== 'RUNNING') return;
    const isGeneric = step.type === 'GENERIC';
    const kind = OUTCOME_OF[step.type];
    const index = isGeneric ? (this.waiting.length ? 0 : -1) : this.waiting.findIndex((w) => w.kind === kind);
    if (index < 0) return;
    const [{ ids }] = this.waiting.splice(index, 1);
    const code = typeof step.exit_code === 'number' ? String(step.exit_code) : output.match(EXIT_CODE)?.[1];
    const failed = step.status === 'ERROR' ? true : code !== undefined ? code !== '0' : null;
    for (const id of ids) this.toolResult(id, at, output, failed);
  }

  /** Once the conversation goes on, what was being asked has been answered. */
  private answered(at: number): void {
    for (const { ids, kind } of this.waiting) {
      if (kind === 'question' || kind === 'notice' || kind === 'command' || kind === 'edit') {
        for (const id of ids) this.toolResult(id, at, '', null);
      }
    }
  }

  private id(): string {
    return `${this.prefix}:${++this.count}`;
  }
}
