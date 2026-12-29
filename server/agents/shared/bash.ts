/* Classifies shell commands into tests, code edits, git delivery actions, probes and reads. */
import { rules } from '../../rules.ts';
import type { TestKind } from '../../types.ts';

export interface BashInfo {
  tests: TestKind[];
  edits: string[];
  commit: string | null;
  pushBranch: string | null;
  pr: boolean;
  merge: boolean;
  probe: boolean;
  read: boolean;
}

const SCRATCH_PATH = /(^|\/)(tmp|temp|var\/folders|scratchpad|\.claude|\.cursor|\.codex|\.gemini|node_modules)(\/|$)/i;
const CODE_EXT =
  /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts|py|rb|go|rs|java|kt|cs|cpp|c|h|hpp|php|swift|scala|vue|svelte|css|scss|less|html|sql|sh|bash|zsh|yaml|yml|toml|json|prisma|graphql|gql|md)$/i;

const TEST_PATTERNS: [TestKind, RegExp][] = [
  ['types', /\b(tsc|typecheck|type-check|mypy|pyright)\b/i],
  ['lint', /\b(eslint|biome|prettier|stylelint|ruff|flake8|pylint|rubocop|golangci-lint|lint)\b/i],
  [
    'unit',
    /\b(vitest|jest|mocha|pytest|ava|tap|cargo test|go test|node\s+--test)\b|\b(npm|pnpm|yarn|bun)\s+(run\s+)?(test|unit)\b/i,
  ],
  [
    'build',
    /\b(npm|pnpm|yarn|bun)\s+(run\s+)?(build|compile)\b|\b(vite|webpack|esbuild|tsup|rollup|next)\s+build\b|\bcargo\s+build\b|\bgo\s+build\b/i,
  ],
  ['browser', /\b(playwright|cypress|puppeteer|e2e)\b/i],
];

const PROBE_CMD =
  /\b(curl|wget|http|psql|mysql|sqlite3|mongosh|redis-cli|kubectl\s+logs|docker\s+logs|journalctl|tail|lsof|ss|netstat)\b/i;
const READ_CMD =
  /^(cat|head|tail|less|more|grep|rg|ag|fd|find|ls|tree|wc|stat|file|git\s+(status|diff|log|show|branch))\b/i;

function isScratch(target: string): boolean {
  const cleaned = target.replace(/^['"]|['"]$/g, '').trim();
  if (!cleaned || cleaned.startsWith('-') || cleaned === '/dev/null') return true;
  return SCRATCH_PATH.test(cleaned);
}

function isCodeFile(target: string): boolean {
  const cleaned = target.replace(/^['"]|['"]$/g, '').trim();
  return !isScratch(cleaned) && CODE_EXT.test(cleaned);
}

/** Extracts heredoc bodies and returns the command text with heredoc bodies stripped. */
function extractHeredocs(raw: string): { stripped: string; bodies: { header: string; body: string }[] } {
  const lines = raw.split('\n');
  const kept: string[] = [];
  const bodies: { header: string; body: string }[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const match = line.match(/<<-?\s*['"]?([A-Za-z_][A-Za-z0-9_]*)['"]?/);
    kept.push(line);
    if (!match) {
      i += 1;
      continue;
    }
    const marker = match[1];
    const bodyLines: string[] = [];
    i += 1;
    while (i < lines.length && lines[i].trim() !== marker) {
      bodyLines.push(lines[i]);
      i += 1;
    }
    bodies.push({ header: line, body: bodyLines.join('\n') });
    i += 1;
  }

  return { stripped: kept.join('\n'), bodies };
}

/** Replaces quoted string literals with empty quotes so words inside them are not parsed as commands. */
function stripQuotes(text: string): string {
  let out = '';
  let quote: string | null = null;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === '\\' && quote === '"') {
        i += 1;
        continue;
      }
      if (ch === quote) {
        quote = null;
        out += ch;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      out += ch;
    } else {
      out += ch;
    }
  }
  return out;
}

/** Splits a shell chain on `&&`, `||`, `;`, `|` or newlines outside quotes. */
function splitChain(text: string): string[] {
  const parts: string[] = [];
  let current = '';
  let quote: string | null = null;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];
    if (quote) {
      current += ch;
      if (ch === '\\' && quote === '"' && next) {
        current += next;
        i += 1;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      current += ch;
      continue;
    }
    if ((ch === '&' && next === '&') || (ch === '|' && next === '|')) {
      if (current.trim()) parts.push(current.trim());
      current = '';
      i += 1;
      continue;
    }
    if (ch === ';' || ch === '\n' || ch === '|') {
      if (current.trim()) parts.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

/** Finds files written by an inline Python or Node script inside a heredoc. */
function scriptEdits(body: string): string[] {
  const vars = new Map<string, string>();
  for (const m of body.matchAll(
    /(?:^|\n)\s*(?:(?:const|let|var)\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*['"]([^'"\n]+)['"]/g,
  )) {
    vars.set(m[1], m[2]);
  }
  const resolve = (expr: string): string | null => {
    const trimmed = expr.trim();
    const literal = trimmed.match(/^['"]([^'"]+)['"]$/);
    if (literal) return literal[1];
    return vars.get(trimmed) ?? null;
  };

  const found: string[] = [];
  // Python: open(target, 'w'|'a'|'x'|'r+'|...)
  for (const m of body.matchAll(/\bopen\(\s*([^,)]+?)\s*,\s*['"]([^'"]*)['"]/g)) {
    if (!/[wax+]/.test(m[2])) continue;
    const target = resolve(m[1]);
    if (target && isCodeFile(target)) found.push(target);
  }
  // Python pathlib: Path(target).write_text / write_bytes
  for (const m of body.matchAll(/\bPath\(\s*([^)]+?)\s*\)\.write_(?:text|bytes)\(/g)) {
    const target = resolve(m[1]);
    if (target && isCodeFile(target)) found.push(target);
  }
  // Node: writeFileSync(target, ...) / writeFile(target, ...)
  for (const m of body.matchAll(/\bwriteFile(?:Sync)?\(\s*([^,)]+)/g)) {
    const target = resolve(m[1]);
    if (target && isCodeFile(target)) found.push(target);
  }
  return found;
}

function unquote(token: string): string {
  return token.replace(/^['"]|['"]$/g, '');
}

function commitMessage(cmd: string): string | null {
  if (!/\bgit\s+commit\b/.test(cmd)) return null;
  const quotedMatch = cmd.match(/(?:^|\s)-m\s+(?:"((?:\\.|[^"\\])*)"|'([^']*)')/);
  if (quotedMatch) return (quotedMatch[1] ?? quotedMatch[2] ?? '').replace(/\\"/g, '"').trim();
  const bareMatch = cmd.match(/(?:^|\s)-m\s+(\S+)/);
  return bareMatch ? bareMatch[1] : '';
}

function pushBranchOf(cmd: string): string | null {
  if (!/\bgit\s+push\b/.test(cmd)) return null;
  const tokens = cmd.split(/\s+/);
  const pushIndex = tokens.indexOf('push');
  if (pushIndex === -1) return null;
  const positional: string[] = [];
  for (let i = pushIndex + 1; i < tokens.length; i += 1) {
    const t = tokens[i];
    if (t === '-o' || t === '--push-option' || t === '--repo') {
      i += 1;
      continue;
    }
    if (t.startsWith('-')) continue;
    positional.push(unquote(t));
  }
  const ref = positional[1] ?? positional[0] ?? null;
  if (!ref) return null;
  return ref.includes(':') ? (ref.split(':').at(-1) ?? null) : ref;
}

export function classifyBash(command: string): BashInfo {
  const { stripped, bodies } = extractHeredocs(command);
  const segments = splitChain(stripped);

  const tests = new Set<TestKind>();
  const edits = new Set<string>();
  let commit: string | null = null;
  let pushBranch: string | null = null;
  let pr = false;
  let merge = false;
  let probe = false;
  let read = false;
  let inScratchDir = false;

  for (const segment of segments) {
    const cdMatch = segment.match(/^cd\s+(.+)$/);
    if (cdMatch) {
      inScratchDir = isScratch(unquote(cdMatch[1].trim()));
      continue;
    }

    const noQuotes = stripQuotes(segment);
    let matchedTest = false;

    for (const [kind, pattern] of TEST_PATTERNS) {
      if (pattern.test(noQuotes)) {
        tests.add(kind);
        matchedTest = true;
      }
    }
    for (const step of rules.testSteps) {
      if (step.command?.test(noQuotes)) {
        tests.add(step.id);
        matchedTest = true;
      }
    }

    const msg = commitMessage(segment);
    if (msg !== null) commit = msg;

    const pushed = pushBranchOf(segment);
    if (pushed) pushBranch = pushed;

    if (/\b(gh\s+pr\s+create|glab\s+mr\s+create)\b/.test(noQuotes) || /merge_request\.create/.test(segment)) {
      pr = true;
    }
    if (/\b(git\s+merge|gh\s+pr\s+merge|glab\s+mr\s+merge)\b/.test(noQuotes)) {
      merge = true;
    }

    // Shell file writes (skip when in scratch dir or when redirecting output of a test command)
    if (!inScratchDir && !matchedTest) {
      // cat / echo / printf / tee redirections: `cat > file`, `cat <<'EOF' >> file`, `tee file`
      if (/^(cat|echo|printf|tee)\b/.test(noQuotes)) {
        for (const m of segment.matchAll(/>>?\s*([^\s;&|<>]+)/g)) {
          const target = unquote(m[1]);
          if (isCodeFile(target)) edits.add(target);
        }
        const teeMatch = segment.match(/^tee\s+(?:-[a-zA-Z]+\s+)*([^\s;&|<>]+)/);
        if (teeMatch) {
          const target = unquote(teeMatch[1]);
          if (isCodeFile(target)) edits.add(target);
        }
      }

      // sed -i ... files
      if (/^sed\b/.test(noQuotes) && /\s-i(\S*)?(\s|$)/.test(noQuotes)) {
        const afterExpr = segment.replace(/^sed\s+(?:-[a-zA-Z]+(?:\s+['"][^'"]*['"])?\s+)*/, '');
        const cleaned = afterExpr.replace(/^(?:'[^']*'|"[^"]*")\s*/, '');
        for (const token of cleaned.split(/\s+/)) {
          const target = unquote(token);
          if (target && !target.startsWith('-') && isCodeFile(target)) edits.add(target);
        }
      }

      // git mv src dst
      const gitMv = segment.match(/^git\s+mv\s+(?:-[a-zA-Z]+\s+)*(\S+)\s+(\S+)/);
      if (gitMv) {
        const dest = unquote(gitMv[2]);
        if (isCodeFile(dest)) edits.add(dest);
      }
    }

    if (PROBE_CMD.test(noQuotes)) probe = true;
    if (READ_CMD.test(noQuotes)) read = true;
  }

  if (!inScratchDir) {
    for (const { header, body } of bodies) {
      if (/\b(python3?|node)\b/.test(stripQuotes(header))) {
        for (const file of scriptEdits(body)) edits.add(file);
      }
    }
  }

  return {
    tests: [...tests],
    edits: [...edits],
    commit,
    pushBranch,
    pr,
    merge,
    probe,
    read,
  };
}
