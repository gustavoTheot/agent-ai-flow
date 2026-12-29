/* Resolves a working directory (including git worktrees) to a stable project id and display name. */
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';

export interface ProjectRef {
  cwd: string;
  projectId: string;
  projectName: string;
}

/** Finds the main repository root when `cwd` is a git worktree. */
function mainRepoOf(cwd: string): string | null {
  try {
    let current = path.resolve(cwd);
    for (;;) {
      const gitPath = path.join(current, '.git');
      try {
        const info = statSync(gitPath);
        if (info.isDirectory()) return current;
        if (info.isFile()) {
          const text = readFileSync(gitPath, 'utf8');
          const match = text.match(/^gitdir:\s*(.+)$/m);
          if (match) {
            const gitDir = path.resolve(current, match[1].trim());
            // Worktree gitdir looks like <main>/.git/worktrees/<name>
            const worktreesIndex = gitDir.lastIndexOf(`${path.sep}.git${path.sep}worktrees${path.sep}`);
            if (worktreesIndex !== -1) return gitDir.slice(0, worktreesIndex);
          }
          return current;
        }
      } catch {
        /* keep climbing */
      }
      const parent = path.dirname(current);
      if (parent === current) return null;
      current = parent;
    }
  } catch {
    return null;
  }
}

export function projectOf(cwd: string, repoRoot?: string): ProjectRef {
  const normalized = path.resolve(cwd);
  const projectId = repoRoot ? path.resolve(repoRoot) : (mainRepoOf(normalized) ?? normalized);
  const projectName = path.basename(projectId) || projectId;
  return { cwd: normalized, projectId, projectName };
}
