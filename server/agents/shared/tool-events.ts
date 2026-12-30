/* Translates normalized tool calls (Bash, Edit, Read, Skill, Jira, Browser...) into Torre events. */
import path from 'node:path';
import { rules } from '../../rules.ts';
import { looseKeys, oneLine } from '../../text.ts';
import type { Ev, EvType } from '../../types.ts';
import { classifyBash } from './bash.ts';
import type { Json } from './json.ts';

export interface ToolEventSpec {
  type: EvType;
  text: string;
  extra?: Partial<Ev>;
}

const PLAN_FILE = /(^|\/)\.claude\/plans\//;
const BROWSER_TOOL = /browser|playwright|puppeteer|chrome_devtools|Claude_Browser/i;
const PROBE_TOOL = /query_logs|logs|sql|query|metrics|trace|sentry|datadog|inspect/i;

function fileName(input: Json): string {
  const file = String(input.file_path ?? input.path ?? input.notebook_path ?? '');
  return file ? path.basename(file) : '';
}

function jiraKeyOf(input: Json): string | null {
  const raw = input.issueIdOrKey ?? input.issueKey ?? input.key;
  return typeof raw === 'string' && raw.trim() ? raw.trim().toUpperCase() : null;
}

function bashEvents(input: Json): ToolEventSpec[] {
  const command = String(input.command ?? '');
  const description = typeof input.description === 'string' ? input.description.trim() : '';
  const info = classifyBash(command);
  const out: ToolEventSpec[] = [];

  for (const file of info.edits) {
    out.push({ type: 'edit', text: `Editando ${path.basename(file)}` });
  }
  if (info.tests.length) {
    out.push({
      type: 'test',
      text: oneLine(description || command, 120),
      extra: { kinds: info.tests, result: 'ran' },
    });
  }
  if (info.commit !== null) {
    const label = info.commit ? `Commit: ${oneLine(info.commit, 90)}` : 'Commit';
    out.push({ type: 'commit', text: label, extra: { candidates: looseKeys(info.commit) } });
  }
  if (info.pushBranch) {
    out.push({
      type: 'push',
      text: `Push de ${info.pushBranch}`,
      extra: { branch: info.pushBranch, candidates: looseKeys(info.pushBranch) },
    });
  }
  if (info.merge) {
    out.push({ type: 'merge', text: oneLine(description || command, 120) });
  }
  if (out.length) return out;

  if (info.probe) return [{ type: 'probe', text: oneLine(description || command, 120) }];
  if (info.read) return [{ type: 'read', text: oneLine(description || command, 120) }];
  return [{ type: 'command', text: oneLine(description || command, 120) }];
}

function skillEvents(input: Json): ToolEventSpec[] {
  const name = String(input.skill ?? input.name ?? '').trim();
  if (name) {
    const step = rules.testSteps.find((s) => s.skill?.test(name));
    if (step) {
      return [{ type: 'test', text: `Testando em ${step.label}`, extra: { kinds: [step.id], result: 'ran' } }];
    }
    if (rules.investigationSkills?.test(name)) {
      return [{ type: 'probe', text: `Skill ${name}` }];
    }
  }
  return [{ type: 'command', text: name ? `Skill ${name}` : 'Skill' }];
}

function jiraEvents(name: string, input: Json): ToolEventSpec[] | null {
  if (/createJiraIssue/i.test(name)) {
    const summary = typeof input.summary === 'string' ? input.summary : undefined;
    return [
      {
        type: 'jira_create',
        text: summary ? `Criando task: ${oneLine(summary, 90)}` : 'Criando task no Jira',
        extra: { ...(summary && { summary }) },
      },
    ];
  }
  const key = jiraKeyOf(input);
  const keys = key ? [key] : undefined;
  if (/transitionJiraIssue/i.test(name)) {
    const status = typeof input.transitionName === 'string' ? input.transitionName : undefined;
    return [
      {
        type: 'jira_status',
        text:
          key && status
            ? `Moveu ${key} para ${status}`
            : key
              ? `Atualizou status de ${key}`
              : 'Atualizou status no Jira',
        extra: { ...(keys && { keys }), ...(status && { status }) },
      },
    ];
  }
  if (/(editJiraIssue|addComment|addOrEditJira)/i.test(name)) {
    return [
      {
        type: 'jira_update',
        text: key ? `Atualizou ${key}` : 'Atualizou task no Jira',
        extra: { ...(keys && { keys }) },
      },
    ];
  }
  if (/getJiraIssue/i.test(name)) {
    return [
      {
        type: 'jira_seen',
        text: key ? `Consultou ${key}` : 'Consultou Jira',
        extra: { ...(keys && { keys }) },
      },
    ];
  }
  return null;
}

export function toolEvents(name: string, input: Json): ToolEventSpec[] {
  if (name === 'Bash') return bashEvents(input);
  if (name === 'TodoWrite' || name === 'mcp__ccd_turn__update_plan') return [];

  if (name === 'Edit' || name === 'Write' || name === 'NotebookEdit') {
    const rawPath = String(input.file_path ?? input.path ?? input.notebook_path ?? '');
    if (PLAN_FILE.test(rawPath)) {
      return [{ type: 'plan', text: `Plano: ${path.basename(rawPath)}` }];
    }
    const base = fileName(input);
    return [{ type: 'edit', text: base ? `Editando ${base}` : 'Editando arquivo' }];
  }

  if (name === 'Read' || name === 'Grep' || name === 'Glob') {
    const target = fileName(input) || String(input.pattern ?? '');
    return [{ type: 'read', text: target ? `Lendo ${oneLine(target, 90)}` : 'Lendo código' }];
  }

  if (name === 'EnterPlanMode') {
    return [{ type: 'plan', text: 'Planejando' }];
  }

  if (name === 'ExitPlanMode') {
    return [{ type: 'question', text: 'Plano pronto para aprovação', extra: { status: 'plan', answered: false } }];
  }

  if (name === 'AskUserQuestion') {
    const list: Json[] = Array.isArray(input.questions) ? input.questions : [];
    const first = list[0] ?? {};
    const question = oneLine(String(first.question ?? input.question ?? 'Precisa da sua resposta'), 200);
    const options: string[] = Array.isArray(first.options)
      ? first.options.map((o: Json) => String(typeof o === 'string' ? o : (o.label ?? ''))).filter(Boolean)
      : [];
    const status = typeof input.status === 'string' ? input.status : undefined;
    return [{ type: 'question', text: question, extra: { options, answered: false, ...(status && { status }) } }];
  }

  if (name === 'Skill') return skillEvents(input);

  if (name === 'Agent' || name === 'Task') {
    const desc = oneLine(String(input.description ?? input.prompt ?? 'Subagente'), 100);
    if (String(input.subagent_type ?? '').toLowerCase() === 'plan') {
      return [{ type: 'plan', text: `Planejando: ${desc}` }];
    }
    return [{ type: 'agent', text: desc }];
  }

  const jira = jiraEvents(name, input);
  if (jira) return jira;

  if (BROWSER_TOOL.test(name)) {
    return [{ type: 'browser', text: 'Testando no navegador' }];
  }

  if (PROBE_TOOL.test(name)) {
    return [{ type: 'probe', text: oneLine(name, 100) }];
  }

  return [{ type: 'command', text: oneLine(name, 100) }];
}
