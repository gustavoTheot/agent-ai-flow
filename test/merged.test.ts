/* A merge is read from the commits of the local repository, so the test builds one. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { MergeChecker } from '../server/flow/merged.ts';
import type { TaskView } from '../server/types.ts';
import { work } from './fixtures.ts';

const repo = await mkdtemp(path.join(tmpdir(), 'torre-merge-'));
after(() => rm(repo, { recursive: true, force: true }));

const git = (...args: string[]) => execFileSync('git', ['-C', repo, ...args], { stdio: 'ignore' });
const commit = (message: string) =>
  git(
    '-c',
    'user.name=t',
    '-c',
    'user.email=t@t',
    '-c',
    'commit.gpgsign=false',
    'commit',
    '--allow-empty',
    '-m',
    message,
  );

git('init');
commit('Merge pull request #7 from org/fix/link.v2');

/** A pushed branch whose PR address never showed in the conversation. */
const pushed = (branch: string) =>
  ({
    id: branch,
    branch,
    projectIds: [repo],
    work: work({ pushed: true, lastAt: Date.now(), reached: { development: { at: Date.now() - 60_000, text: '' } } }),
  }) as TaskView;

test('a branch merged through a GitHub PR is recognised without the PR address', async () => {
  const checker = new MergeChecker();
  // Names that only look alike must not count.
  await checker.check([pushed('fix/link.v2'), pushed('fix/link'), pushed('fix/linkXv2'), pushed('link.v2')]);
  assert.deepEqual([...checker.merged], ['fix/link.v2']);
});
