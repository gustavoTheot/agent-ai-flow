/* Judges the outcome of one or more test steps from command output and exit status. */
import { rules } from '../../rules.ts';
import { oneLine } from '../../text.ts';
import type { TestKind, TestResult } from '../../types.ts';

export interface TestVerdict {
  result: TestResult;
  failed: TestKind[];
  detail: string;
}

const KIND_FAILURES: Record<string, RegExp> = {
  types: /error TS\d+|Found \d+ errors? in|type error|mypy:.*error/i,
  lint: /\b\d+\s+errors?\b.*\bwarnings?\b|✖\s*\d+\s+problems?|Found \d+ errors?\.|biome.*error|eslint.*error/i,
  unit: /Tests?\s+\d+\s+failed|\b\d+\s+failed\b|\bFAIL\s+\S|AssertionError|not ok \d+|\d+\s+failing\b/i,
  build: /Build failed|ERROR in |RollupError|Failed to compile|error during build/i,
  browser: /TimeoutError|\b\d+\s+failed\b|AssertionError/i,
};

function failurePattern(kind: TestKind): RegExp | null {
  const custom = rules.testSteps.find((s) => s.id === kind);
  if (custom) return custom.failure;
  return KIND_FAILURES[kind] ?? null;
}

function firstFailureLine(output: string, pattern?: RegExp | null): string {
  const lines = output
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (pattern) {
    const hit = lines.find((line) => pattern.test(line));
    if (hit) return oneLine(hit, 180);
  }
  const generic = lines.find((line) => /fail|error|err!|exception|exit code [1-9]/i.test(line));
  return oneLine(generic ?? lines.at(-1) ?? '', 180);
}

export function judgeTests(kinds: TestKind[], output: string, isError: boolean | null): TestVerdict {
  if (!kinds.length) return { result: 'ran', failed: [], detail: '' };

  const matched: TestKind[] = [];
  let matchedPattern: RegExp | null = null;
  for (const kind of kinds) {
    const pattern = failurePattern(kind);
    if (pattern?.test(output)) {
      matched.push(kind);
      matchedPattern ??= pattern;
    }
  }

  if (matched.length) {
    return {
      result: 'failed',
      failed: matched,
      detail: firstFailureLine(output, matchedPattern),
    };
  }

  if (isError === true) {
    const failed = kinds.length === 1 ? [...kinds] : [kinds[kinds.length - 1]];
    return {
      result: 'failed',
      failed,
      detail: firstFailureLine(output),
    };
  }

  if (isError === false) {
    return { result: 'passed', failed: [], detail: '' };
  }

  return { result: 'ran', failed: [], detail: '' };
}
