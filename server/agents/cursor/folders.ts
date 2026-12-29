/* Cursor names a project folder after its path, with every separator turned into a dash. */
import path from 'node:path';
import { safeReaddir } from '../shared/files.ts';

const slugOf = (name: string): string => name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** How far into the disk a name can be followed: the deepest folder that exists and what is left of the name. */
interface Match {
  folder: string;
  rest: string;
}

async function follow(slug: string, from: string): Promise<Match> {
  let best: Match = { folder: from, rest: slug };
  for (const entry of await safeReaddir(from)) {
    if (!entry.isDirectory()) continue;
    const name = slugOf(entry.name);
    if (!name) continue;
    if (slug === name) return { folder: path.join(from, entry.name), rest: '' };
    if (slug.startsWith(`${name}-`)) {
      const found = await follow(slug.slice(name.length + 1), path.join(from, entry.name));
      if (found.rest.length < best.rest.length) best = found;
    }
    if (!best.rest) break;
  }
  return best;
}

/** A folder that no longer exists is still named by the paths the agent used inside it. */
function namedIn(slug: string, transcript: string): string | null {
  for (const [, file] of transcript.matchAll(/"(\/[^"\\\n]+)/g)) {
    for (let folder = file; folder !== path.dirname(folder); folder = path.dirname(folder)) {
      if (slugOf(folder) === slug) return folder;
    }
  }
  return null;
}

/**
 * Finds which folder a name came from, walking the disk since folder names may have dashes of their own.
 * For a folder that is gone, the transcript tells; failing that, what is left of the name is one folder.
 */
export async function folderOf(slug: string, transcript: () => Promise<string>): Promise<string> {
  const { folder, rest } = await follow(slug, path.parse(process.cwd()).root);
  if (!rest) return folder;
  return namedIn(slug, await transcript()) ?? path.join(folder, rest);
}
