/*
 * What differs from one team to another, read once from TORRE_HOME/rules.json when the Torre starts. Without the
 * file, only the common test steps are recognised.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { TORRE_HOME } from './paths.ts';

/** A test step of the team's own, such as a run against a staging environment. */
export interface TestStep {
  id: string;
  label: string;
  /** Matched against each command of a chain. */
  command: RegExp | null;
  /** Matched against the name of a skill. */
  skill: RegExp | null;
  /** Found in the output, it means the step failed. */
  failure: RegExp;
}

export interface Rules {
  testSteps: TestStep[];
  /** Skills that only look into something, so using one counts as investigating. */
  investigationSkills: RegExp | null;
  /** Task keys to believe in before any task tool names one: ENG for ENG-123. */
  taskPrefixes: string[];
}

const FAILED_EXIT = '(^|\\n)Exit code [1-9]';

export const rules: Rules = { testSteps: [], investigationSkills: null, taskPrefixes: [] };

/** Replaces the rules with what `raw` says, and returns what in it could not be used. */
export function applyRules(raw: unknown): string[] {
  const problems: string[] = [];
  const file = (raw ?? {}) as Record<string, unknown>;
  const list = (name: string): unknown[] => {
    const value = file[name] ?? [];
    if (Array.isArray(value)) return value;
    problems.push(`"${name}" deveria ser uma lista`);
    return [];
  };
  const pattern = (source: unknown, where: string): RegExp | null => {
    if (typeof source !== 'string' || !source) return null;
    try {
      return new RegExp(source, 'i');
    } catch {
      problems.push(`${where}: expressão inválida "${source}"`);
      return null;
    }
  };

  rules.testSteps = list('testSteps').flatMap((entry) => {
    const step = (entry ?? {}) as Record<string, unknown>;
    const id = typeof step.id === 'string' ? step.id : '';
    const command = pattern(step.command, `etapa ${id}`);
    const skill = pattern(step.skill, `etapa ${id}`);
    if (!id || (!command && !skill)) {
      problems.push('cada etapa de teste precisa de "id" e de "command" ou "skill"');
      return [];
    }
    const label = typeof step.label === 'string' && step.label ? step.label : id;
    const failure = pattern(step.failure, `etapa ${id}`) ?? new RegExp(FAILED_EXIT);
    return [{ id, label, command, skill, failure }];
  });
  const skills = list('investigationSkills').filter((s) => typeof s === 'string' && s);
  rules.investigationSkills = skills.length ? pattern(skills.join('|'), 'investigationSkills') : null;
  rules.taskPrefixes = list('taskPrefixes').flatMap((p) => (typeof p === 'string' ? [p.toUpperCase()] : []));
  return problems;
}

export async function loadRules(file = path.join(TORRE_HOME, 'rules.json')): Promise<void> {
  let problems: string[];
  try {
    problems = applyRules(JSON.parse(await readFile(file, 'utf8')));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    problems = [(error as Error).message];
  }
  for (const problem of problems) console.error(`Regras (${file}): ${problem}`);
}
