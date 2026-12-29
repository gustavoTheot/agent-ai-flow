/*
 * Cursor keeps one JSON line per message. It records neither the output of the tools nor a time per message,
 * so tests show as run, without a verdict, and the times are those of the requests.
 */
import path from 'node:path';
import type { ChecklistItem } from '../../types.ts';
import type { Json } from '../shared/json.ts';
import type { LineParser } from '../shared/jsonl-reader.ts';
import { Transcript } from '../shared/transcript.ts';

const STAMP = /(\w{3}) (\d{1,2}), (\d{4}), (\d{1,2}):(\d{2}) (AM|PM) \(UTC([+-]\d{1,2})(?::(\d{2}))?\)/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Tools that stop and wait for the person. */
const ASKS = new Set(['AskUserQuestion', 'ExitPlanMode']);

/** "Thursday, Jul 30, 2026, 8:53 AM (UTC-3)", as Cursor writes it above each request. */
export function stampOf(text: string): number {
  const match = text.match(STAMP);
  if (!match) return 0;
  const [, month, day, year, hour, minute, half, offset, offsetMinutes] = match;
  const hours = (Number(hour) % 12) + (half === 'PM' ? 12 : 0);
  const shift = Number(offset) * 60 + Math.sign(Number(offset)) * Number(offsetMinutes ?? 0);
  return Date.UTC(Number(year), MONTHS.indexOf(month), Number(day), hours, Number(minute) - shift);
}

/** What Cursor writes in the person's place when a background task or a subagent finishes. */
const AUTOMATIC = /^(Briefly inform the user about the task result|Perform any necessary follow-up actions)/;

export function requestOf(text: string): string | null {
  const request = text.match(/<user_query>([\s\S]*?)<\/user_query>/)?.[1]?.trim();
  return request && !AUTOMATIC.test(request) ? request : null;
}

/** Cursor leaves a mark where it removed something from a reply. */
const spoken = (text: string): string => text.replaceAll('[REDACTED]', '').trim();

export class CursorParser extends Transcript implements LineParser {
  private readonly prefix: string;
  /** Used when nothing in the file says the time, as in a subagent. */
  private readonly startedAt: number;
  private clock = 0;
  private count = 0;
  private asked: string[] = [];
  private todos = new Map<string, ChecklistItem>();

  constructor(options: { file: string; subagent: boolean; startedAt: number }) {
    super(options);
    this.prefix = `cursor:${path.basename(options.file, '.jsonl')}`;
    this.startedAt = options.startedAt;
  }

  line(raw: string): void {
    let record: Json;
    try {
      record = JSON.parse(raw);
    } catch {
      return;
    }
    // Anything written after a question means it was answered.
    this.answered();
    if (record.type === 'turn_ended') {
      if (record.status !== 'error') return;
      const text = String(record.error ?? 'Erro no Cursor');
      if (/abort/i.test(text)) this.interrupted(this.id(), this.tick());
      else this.failure(this.id(), this.tick(), text);
      return;
    }
    const blocks: Json[] = Array.isArray(record.message?.content) ? record.message.content : [];
    for (const block of blocks) {
      if (record.role === 'user' && block.type === 'text') this.request(block.text ?? '');
      else if (block.type === 'text') this.reply(this.id(), this.tick(), spoken(block.text ?? ''));
      else if (block.type === 'tool_use') this.tool(block.name ?? '', block.input ?? {});
    }
  }

  /** Text without a request inside is something Cursor added on its own. */
  private request(text: string): void {
    this.clock = Math.max(this.clock, stampOf(text));
    const request = requestOf(text);
    if (request) this.prompt(this.id(), this.tick(), request);
  }

  /** Translates a Cursor tool to the names the Torre knows. */
  private tool(name: string, input: Json): void {
    const call = (tool: string, args: Json) => {
      const id = this.id();
      this.toolCall(id, this.tick(), tool, args);
      if (ASKS.has(tool)) this.asked.push(id);
    };
    const file = { file_path: input.path };
    if (name === 'Shell') call('Bash', input);
    else if (name === 'StrReplace' || name === 'Delete') call('Edit', file);
    else if (name === 'Write' || name === 'Read') call(name, file);
    else if (name === 'Glob') call('Glob', { pattern: input.glob_pattern });
    else if (name === 'TodoWrite') call('TodoWrite', { todos: this.mergedTodos(input) });
    else if (name === 'CreatePlan') call('ExitPlanMode', {});
    else if (name === 'AskQuestion') {
      const questions = (input.questions ?? []).map((q: Json) => ({ ...q, question: q.prompt ?? q.question }));
      call('AskUserQuestion', { questions });
    } else if (name === 'CallMcpTool' || name === 'CallDynamicTool') {
      const server: string = input.server ?? input.namespace ?? '';
      const tool: string = input.toolName ?? '';
      call(/browser/i.test(server) ? 'browser:navigate' : `mcp__${server}__${tool}`, input.arguments ?? {});
    } else call(name, input);
  }

  /** Cursor may send only the items that changed. */
  private mergedTodos(input: Json): ChecklistItem[] {
    if (!input.merge) this.todos.clear();
    for (const todo of input.todos ?? []) {
      if (todo.status === 'cancelled') this.todos.delete(todo.id);
      else {
        const before = this.todos.get(todo.id);
        const content: string = todo.content ?? before?.content ?? '';
        this.todos.set(todo.id, { content, status: todo.status ?? before?.status ?? 'pending' });
      }
    }
    return [...this.todos.values()];
  }

  private answered(): void {
    for (const id of this.asked) this.toolResult(id, this.clock, '', null);
    this.asked = [];
  }

  private id(): string {
    return `${this.prefix}:${++this.count}`;
  }

  /** Keeps the order of what happened between two requests. */
  private tick(): number {
    this.clock = (this.clock || this.startedAt) + 1;
    return this.clock;
  }
}
