/* Text helpers shared by the transcript reader and the stage rules. */

const DEFAULT_BRANCHES = new Set([
  'main',
  'master',
  'develop',
  'developer',
  'development',
  'dev',
  'homolog',
  'staging',
  'HEAD',
  '',
]);
const LOOSE_KEY = /(?<![A-Za-z0-9])([A-Za-z][A-Za-z0-9]{1,5})-(\d{1,6})(?![A-Za-z0-9])/g;

export const isWorkBranch = (branch: string | undefined): branch is string => !!branch && !DEFAULT_BRANCHES.has(branch);

/** Replies are written in markdown; the strips show plain text. */
export const plain = (markdown: string): string =>
  markdown
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(^|\n)\s{0,3}(#{1,6}\s+|[-*]\s+|>\s*)/g, '$1')
    .replace(/\*\*|__|`/g, '');

/** Anything shaped like a Jira key. Which prefixes are real is decided later. */
export function looseKeys(text: string): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(LOOSE_KEY)) found.add(`${m[1].toUpperCase()}-${m[2]}`);
  return [...found];
}

export const oneLine = (text: string, max = 160): string => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};
