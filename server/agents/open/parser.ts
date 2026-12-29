/* The open format, for any agent without an adapter of its own. It is described in docs/AGENTES.md. */
import path from 'node:path';
import type { Json } from '../shared/json.ts';
import type { LineParser } from '../shared/jsonl-reader.ts';
import { Transcript } from '../shared/transcript.ts';

export class OpenParser extends Transcript implements LineParser {
  private readonly prefix: string;
  private count = 0;

  constructor(options: { file: string; subagent: boolean }) {
    super(options);
    this.prefix = `open:${path.basename(options.file, '.jsonl')}`;
  }

  line(raw: string): void {
    let record: Json;
    try {
      record = JSON.parse(raw);
    } catch {
      return;
    }
    const at = Date.parse(record.at ?? '') || 0;
    const id = `${this.prefix}:${++this.count}`;
    const text = String(record.text ?? '');
    // A call that has its own id may receive its result in a later line.
    const callId = record.id === undefined ? id : `${this.prefix}:call:${record.id}`;
    const output = String(record.output ?? '');
    const failed = typeof record.failed === 'boolean' ? record.failed : null;

    if (record.type === 'session') {
      this.cwd = record.cwd ?? this.cwd;
      this.branch = record.branch ?? this.branch;
      this.model = record.model ?? this.model;
    } else if (record.type === 'prompt') this.prompt(id, at, text);
    else if (record.type === 'reply') this.reply(id, at, text);
    else if (record.type === 'error') this.failure(id, at, text);
    else if (record.type === 'interrupt') this.interrupted(id, at);
    else if (record.type === 'result') this.toolResult(callId, at, output, failed);
    else if (record.type === 'pr' && /^https?:\/\//.test(record.url ?? '')) {
      this.openedPr(record.url, at, this.branch ?? undefined);
    } else if (record.type === 'tool') {
      if (record.branch) this.branch = record.branch;
      this.toolCall(callId, at, String(record.name ?? ''), record.input ?? {});
      if (record.output !== undefined || failed !== null) this.toolResult(callId, at, output, failed);
    }
  }
}
