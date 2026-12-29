/* Reads the lines of one Claude Code transcript, as they arrive. */
import type { Json } from '../shared/json.ts';
import type { LineParser } from '../shared/jsonl-reader.ts';
import { Transcript } from '../shared/transcript.ts';

const SKIPPED_PREFIXES = ['{"type":"api-request', '{"type":"file-history', '{"type":"atis-latch"'];
/** Commands about the conversation itself, not about the work. */
const HOUSEKEEPING = /^\/(context|cost|clear|compact|model|config|usage|status|help|mcp)$/;

export class TranscriptParser extends Transcript implements LineParser {
  customTitle: string | null = null;

  line(raw: string): void {
    if (!raw || SKIPPED_PREFIXES.some((p) => raw.startsWith(p))) return;
    let record: Json;
    try {
      record = JSON.parse(raw);
    } catch {
      return;
    }
    this.record(record);
  }

  record(r: Json): void {
    if (r.type === 'custom-title' && r.customTitle) this.customTitle = r.customTitle;
    if (r.type === 'relocated' && r.relocatedCwd) this.cwd = r.relocatedCwd;
    const at = Date.parse(r.timestamp ?? '') || 0;
    if (r.type === 'pr-link' && r.prUrl) {
      this.openedPr(r.prUrl, at, this.branch ?? undefined);
      return;
    }
    if (r.type !== 'user' && r.type !== 'assistant') return;
    if (r.cwd) this.cwd = r.cwd;
    if (r.gitBranch) this.branch = r.gitBranch;
    if (r.type === 'assistant') this.assistant(r, at);
    else this.user(r, at);
  }

  /** A user record carries either the output of tools or something the person wrote. */
  private user(r: Json, at: number): void {
    const content = r.message?.content;
    const blocks: Json[] = Array.isArray(content) ? content : [];
    const results = blocks.filter((b) => b.type === 'tool_result');
    if (results.length) {
      for (const result of results) {
        const output =
          typeof result.content === 'string'
            ? result.content
            : (result.content ?? []).map((c: Json) => c.text ?? '').join('\n');
        this.toolResult(result.tool_use_id, at, output, result.is_error === true);
      }
      return;
    }
    if (this.subagent || r.isMeta || r.isCompactSummary || r.isSidechain) return;

    const raw =
      typeof content === 'string'
        ? content
        : blocks
            .filter((b) => b.type === 'text')
            .map((b) => b.text)
            .join('\n');
    if (raw.startsWith('[Request interrupted')) {
      this.interrupted(r.uuid, at);
      return;
    }
    // Messages written by the app or by another session are not requests of the person.
    if ((r.origin?.kind && r.origin.kind !== 'human') || (r.turnOrigin && r.turnOrigin !== 'human')) return;
    const text = typedRequest(raw);
    if (text) this.prompt(r.uuid, at, text);
  }

  private assistant(r: Json, at: number): void {
    const message = r.message ?? {};
    const blocks: Json[] = Array.isArray(message.content) ? message.content : [];
    if (r.isApiErrorMessage) {
      this.failure(r.uuid, at, blocks.map((b) => b.text ?? '').join(' ') || r.error || 'Erro de API');
      return;
    }
    if (message.model && message.model !== '<synthetic>' && !this.subagent) this.model = message.model;
    for (const block of blocks) {
      if (block.type === 'text' && block.text) this.reply(`${r.uuid}:text`, at, block.text);
      if (block.type === 'tool_use') this.toolCall(block.id, at, block.name ?? '', block.input ?? {});
    }
  }
}

/** What the person really typed, without what the app adds around it. Null when there is nothing of theirs. */
function typedRequest(raw: string): string | null {
  const command = raw.match(/<command-name>([^<]+)<\/command-name>/);
  if (command) {
    if (HOUSEKEEPING.test(command[1])) return null;
    const args = raw.match(/<command-args>([\s\S]*?)<\/command-args>/)?.[1] ?? '';
    return `${command[1]} ${args}`;
  }
  const typed = raw
    .replace(/<(system-reminder|pasted_content|uploaded_files)[^>]*>[\s\S]*?<\/\1[^>]*>/g, ' ')
    .replace(/\[(Image|Request interrupted)[^\]]*\]/g, ' ');
  // Attachments are only worth mentioning when nothing else was written.
  const text = typed.trim() || (typed === raw ? '' : 'Enviou um anexo');
  if (!text || /^<|^This session is being continued/.test(text)) return null;
  return text;
}
