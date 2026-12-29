/* Base conversation accumulator shared by all agent transcript parsers. */
import { looseKeys, oneLine } from '../../text.ts';
import type { ChecklistItem, Ev } from '../../types.ts';
import type { Conversation } from '../agent.ts';
import type { Json } from './json.ts';
import { judgeTests } from './test-output.ts';
import { toolEvents } from './tool-events.ts';

interface PendingCall {
  name: string;
  input: Json;
  events: Ev[];
}

const PR_URL = /https?:\/\/[^\s"'<>)]+(?:\/-\/merge_requests\/\d+|\/pull\/\d+)/g;
const JIRA_KEY_IN_JSON = /"key"\s*:\s*"([A-Za-z][A-Za-z0-9]+-\d+)"/;
const JIRA_STATUS_NAME = /"statusName"\s*:\s*"([^"]+)"/;
const JIRA_STATUS_OBJ = /"status"\s*:\s*\{[^{}]*"name"\s*:\s*"([^"]+)"/;
const JIRA_SUMMARY_OBJ = /"summary"\s*:\s*"([^"]+)"/;

function prLabel(url: string): string {
  const gitlab = url.match(/\/([^/]+)\/-\/merge_requests\/(\d+)/);
  if (gitlab) return `${gitlab[1]} MR !${gitlab[2]}`;
  const github = url.match(/\/([^/]+)\/pull\/(\d+)/);
  if (github) return `${github[1]} PR #${github[2]}`;
  return oneLine(url, 80);
}

function normalizeStatus(raw: unknown): ChecklistItem['status'] {
  if (raw === 'completed' || raw === 'done') return 'completed';
  if (raw === 'in_progress' || raw === 'active') return 'in_progress';
  return 'pending';
}

export class Transcript implements Conversation {
  events: Ev[] = [];
  checklist: ChecklistItem[] = [];
  checklistAt = 0;
  branch: string | null = null;
  model: string | null = null;
  cwd: string | null = null;

  protected readonly subagent: boolean;
  private pending = new Map<string, PendingCall>();
  private seenPrs = new Set<string>();
  private prSeq = 0;

  constructor(options: { subagent?: boolean } = {}) {
    this.subagent = options.subagent === true;
  }

  protected prompt(id: string, at: number, text: string): void {
    const clean = text.trim();
    if (!clean) return;
    this.push({
      id,
      at,
      type: 'prompt',
      text: clean,
      candidates: looseKeys(clean),
      branch: this.branch ?? undefined,
    });
  }

  protected reply(id: string, at: number, text: string): void {
    const clean = text.trim();
    if (!clean) return;
    this.push({
      id,
      at,
      type: 'reply',
      text: clean,
      candidates: looseKeys(clean),
      branch: this.branch ?? undefined,
    });
  }

  protected failure(id: string, at: number, text: string): void {
    this.push({
      id,
      at,
      type: 'error',
      text: oneLine(text, 240),
    });
  }

  protected interrupted(id: string, at: number): void {
    this.push({
      id,
      at,
      type: 'interrupt',
      text: 'Interrompido',
    });
  }

  protected openedPr(url: string, at: number, branch?: string): void {
    if (!/^https?:\/\//.test(url) || this.seenPrs.has(url)) return;
    this.seenPrs.add(url);
    this.push({
      id: `pr:${++this.prSeq}:${url}`,
      at,
      type: 'pr',
      text: `Abriu ${prLabel(url)}`,
      url,
      branch: branch ?? this.branch ?? undefined,
    });
  }

  protected toolCall(id: string, at: number, name: string, input: Json): void {
    if (name === 'TodoWrite') {
      const todos = Array.isArray(input.todos) ? input.todos : [];
      this.checklist = todos
        .map((t: Json) => ({ content: String(t.content ?? ''), status: normalizeStatus(t.status) }))
        .filter((t) => t.content);
      this.checklistAt = at;
      return;
    }

    if (name === 'mcp__ccd_turn__update_plan') {
      this.updatePlan(input, at);
      return;
    }

    const specs = toolEvents(name, input);
    const created: Ev[] = [];
    specs.forEach((spec, index) => {
      const ev: Ev = {
        id: specs.length > 1 ? `${id}:${index}` : id,
        at,
        type: spec.type,
        text: spec.text,
        branch: this.branch ?? undefined,
        ...spec.extra,
      };
      this.push(ev);
      created.push(ev);
    });
    this.pending.set(id, { name, input, events: created });
  }

  protected toolResult(id: string, at: number, output: string, failed: boolean | null): void {
    const call = this.pending.get(id);
    if (!call) return;
    this.pending.delete(id);

    for (const ev of call.events) {
      if (ev.type === 'question') ev.answered = true;
    }

    if (call.events.some((e) => e.type.startsWith('jira_'))) {
      this.handleJiraResult(call.events, output, failed);
      return;
    }

    for (const ev of call.events) {
      if (ev.type === 'test' && ev.kinds?.length) {
        const verdict = judgeTests(ev.kinds, output, failed);
        ev.result = verdict.result;
        if (ev.kinds.length > 1 && verdict.failed.length) ev.failedKinds = verdict.failed;
        if (verdict.detail) ev.detail = verdict.detail;
      }
    }

    for (const match of output.matchAll(PR_URL)) {
      this.openedPr(match[0], at, this.branch ?? undefined);
    }
  }

  private handleJiraResult(events: Ev[], output: string, failed: boolean | null): void {
    if (failed === true) {
      const remove = new Set(events);
      this.events = this.events.filter((e) => !remove.has(e));
      return;
    }

    for (const ev of events) {
      if (ev.type === 'jira_create') {
        const key = output.match(JIRA_KEY_IN_JSON)?.[1]?.toUpperCase();
        if (key) {
          ev.keys = [key];
          ev.text = `Criou ${key}`;
        }
      } else if (ev.type === 'jira_status') {
        const statusName = output.match(JIRA_STATUS_NAME)?.[1] ?? output.match(JIRA_STATUS_OBJ)?.[1];
        if (statusName && !ev.status) ev.status = statusName;
        const key = ev.keys?.[0];
        if (key && ev.status) ev.text = `Moveu ${key} para ${ev.status}`;
      } else if (ev.type === 'jira_seen') {
        const statusName = output.match(JIRA_STATUS_OBJ)?.[1];
        const summary = output.match(JIRA_SUMMARY_OBJ)?.[1];
        if (statusName) ev.status = statusName;
        if (summary) ev.summary = summary;
      }
    }
  }

  private updatePlan(input: Json, at: number): void {
    if (Array.isArray(input.items)) {
      this.checklist = input.items
        .map((t: Json) => ({ content: String(t.content ?? ''), status: normalizeStatus(t.status) }))
        .filter((t) => t.content);
      this.checklistAt = at;
      return;
    }
    if (input.advance) {
      const current = this.checklist.findIndex((i) => i.status === 'in_progress');
      if (current >= 0) this.checklist[current].status = 'completed';
      const next = this.checklist.findIndex((i) => i.status === 'pending');
      if (next >= 0) this.checklist[next].status = 'in_progress';
      this.checklistAt = at;
    }
  }

  private push(ev: Ev): void {
    if (this.subagent) ev.subagent = true;
    this.events.push(ev);
  }
}
