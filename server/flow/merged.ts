/* Detects merged PR/MRs from the merge commits already fetched into the local repository. Read-only. */
import { execFile } from 'node:child_process';
import type { TaskView } from '../types.ts';

const RECHECK_MS = 3 * 60_000;
/** Older work is not worth asking git about over and over. */
const WORTH_CHECKING_MS = 45 * 24 * 3600_000;
/** Clock difference tolerated between a transcript and a merge commit made on the server. */
const SLACK_MS = 10 * 60_000;

interface MergePattern {
  pattern: string;
  /** An extended regular expression; otherwise the text is searched as it is. */
  regex?: boolean;
  /** Merges older than this do not count. */
  after: number;
}

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function mergePatterns(task: TaskView): MergePattern[] {
  const patterns: MergePattern[] = [];
  const url = task.work.prs.at(-1)?.url ?? '';
  const gitlab = url.match(/^https?:\/\/[^/]+\/(.+?)\/-\/merge_requests\/(\d+)/);
  const github = url.match(/\/pull\/(\d+)/);
  if (gitlab) patterns.push({ pattern: `See merge request ${gitlab[1]}!${gitlab[2]}`, after: 0 });
  if (github) patterns.push({ pattern: `Merge pull request #${github[1]} `, after: 0 });
  // A branch name can be reused, so this only counts if the merge is newer than the last change.
  const changedAt = task.work.reached.development?.at ?? task.work.reached.delivery?.at;
  if (task.branch && changedAt) {
    const after = changedAt - SLACK_MS;
    patterns.push({ pattern: `Merge branch '${task.branch}'`, after });
    // GitHub names the branch after the owner, which is all there is when the PR address was never seen.
    const fromOwner = `^Merge pull request #[0-9]+ from [^/]+/${escaped(task.branch)}$`;
    patterns.push({ pattern: fromOwner, regex: true, after });
  }
  return patterns;
}

const git = (cwd: string, args: string[]) =>
  new Promise<string>((resolve) => {
    execFile('git', ['-C', cwd, ...args], { timeout: 5_000 }, (error, stdout) => resolve(error ? '' : stdout));
  });

export class MergeChecker {
  readonly merged = new Set<string>();
  private checked = new Map<string, number>();

  /** Returns true when a task turned out to be merged. */
  async check(tasks: TaskView[]): Promise<boolean> {
    let changed = false;
    for (const task of tasks) {
      if (this.merged.has(task.id) || !(task.work.prs.length || task.work.pushed)) continue;
      if (Date.now() - task.work.lastAt > WORTH_CHECKING_MS) continue;
      if (Date.now() - (this.checked.get(task.id) ?? 0) < RECHECK_MS) continue;
      this.checked.set(task.id, Date.now());
      if (await isMerged(task)) {
        this.merged.add(task.id);
        changed = true;
      }
    }
    return changed;
  }
}

async function isMerged(task: TaskView): Promise<boolean> {
  for (const { pattern, regex, after } of mergePatterns(task)) {
    for (const root of task.projectIds) {
      if (root === 'scratch') continue;
      const how = regex ? '--extended-regexp' : '--fixed-strings';
      const out = await git(root, ['log', '--all', how, `--grep=${pattern}`, '-n', '1', '--format=%ct']);
      if (out.trim() && Number(out) * 1000 >= after) return true;
    }
  }
  return false;
}
