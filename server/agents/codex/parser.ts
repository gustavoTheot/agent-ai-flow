/*
 * Codex writes one item per line in its rollout files: { timestamp, type, payload }.
 * Written from the source of openai/codex and not yet checked against a real session.
 */
import path from 'node:path';
import type { Json } from '../shared/json.ts';
import type { LineParser } from '../shared/jsonl-reader.ts';
import { Transcript } from '../shared/transcript.ts';

const SHELLS = new Set(['bash', 'sh', 'zsh']);
const EXIT_CODE = /(?:"exit_code"\s*:\s*|Exit code:\s*|Process exited with code\s*)(\d+)/;
const PATCHED_FILE = /^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm;

/** The command of a call: a string, or the arguments of a program, often a shell running one. */
export function commandOf(args: Json): string {
  const command = args.command ?? args.cmd ?? '';
  if (!Array.isArray(command)) return String(command);
  const [program, flag, script] = command;
  return script && SHELLS.has(path.basename(program)) && /^-l?c$/.test(flag) ? script : command.join(' ');
}

const parsed = (text: unknown): Json => {
  if (typeof text !== 'string') return (text ?? {}) as Json;
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
};

export class CodexParser extends Transcript implements LineParser {
  private readonly prefix: string;
  private count = 0;
  /** A patch call stands for one edit per file, so one call id may cover several. */
  private calls = new Map<string, string[]>();

  constructor(options: { file: string; subagent: boolean }) {
    super(options);
    this.prefix = `codex:${path.basename(options.file, '.jsonl')}`;
  }

  line(raw: string): void {
    let record: Json;
    try {
      record = JSON.parse(raw);
    } catch {
      return;
    }
    const at = Date.parse(record.timestamp ?? '') || 0;
    const item: Json = record.payload ?? record;
    if (record.type === 'session_meta' || record.type === 'turn_context') this.context(item);
    else if (record.type === 'event_msg') this.event(item, at);
    else if (record.type === 'response_item') this.item(item, at);
  }

  private context(item: Json): void {
    this.cwd = item.cwd ?? this.cwd;
    this.model = item.model ?? this.model;
    this.branch = item.git?.branch ?? this.branch;
  }

  /** What was said; the response items repeat it, so only these are read. */
  private event(item: Json, at: number): void {
    const id = `${this.prefix}:${++this.count}`;
    if (item.type === 'user_message') this.prompt(id, at, String(item.message ?? ''));
    else if (item.type === 'agent_message') this.reply(id, at, String(item.message ?? ''));
    else if (item.type === 'turn_aborted') this.interrupted(id, at);
    else if (item.type === 'error') this.failure(id, at, String(item.message ?? 'Erro no Codex'));
  }

  private item(item: Json, at: number): void {
    const callId: string = item.call_id ?? item.id ?? '';
    if (item.type === 'function_call') {
      const name = item.namespace ? `mcp__${item.namespace}__${item.name}` : String(item.name);
      this.tool(callId, at, name, parsed(item.arguments));
    } else if (item.type === 'custom_tool_call') {
      if (item.name === 'apply_patch') this.patch(callId, at, String(item.input ?? ''));
      else this.tool(callId, at, String(item.name), parsed(item.input));
    } else if (item.type === 'local_shell_call') this.tool(callId, at, 'shell', item.action ?? {});
    else if (item.type === 'function_call_output' || item.type === 'custom_tool_call_output') {
      this.output(callId, at, item.output);
    }
  }

  private tool(callId: string, at: number, name: string, args: Json): void {
    if (name === 'shell' || name === 'shell_command' || name === 'exec_command') {
      const command = commandOf(args);
      const patch = command.startsWith('apply_patch') ? command : null;
      if (patch) this.patch(callId, at, patch);
      else this.call(callId, at, 'Bash', { command });
    } else if (name === 'apply_patch') this.patch(callId, at, String(args.input ?? args.patch ?? ''));
    else if (name === 'update_plan') {
      const todos = (args.plan ?? []).map((p: Json) => ({ content: p.step, status: p.status }));
      this.call(callId, at, 'TodoWrite', { todos });
    } else this.call(callId, at, name, args);
  }

  private patch(callId: string, at: number, patch: string): void {
    for (const [, file] of patch.matchAll(PATCHED_FILE)) this.call(callId, at, 'Edit', { file_path: file.trim() });
  }

  private call(callId: string, at: number, tool: string, input: Json): void {
    const id = `${this.prefix}:${++this.count}`;
    this.calls.set(callId, [...(this.calls.get(callId) ?? []), id]);
    this.toolCall(id, at, tool, input);
  }

  private output(callId: string, at: number, output: unknown): void {
    const body = typeof output === 'string' ? output : JSON.stringify(output ?? '');
    const code = body.match(EXIT_CODE)?.[1];
    const success = (output as Json | undefined)?.success;
    const failed = code !== undefined ? code !== '0' : typeof success === 'boolean' ? !success : null;
    const text: string = parsed(body).output ?? body;
    for (const id of this.calls.get(callId) ?? []) this.toolResult(id, at, text, failed);
    this.calls.delete(callId);
  }
}
