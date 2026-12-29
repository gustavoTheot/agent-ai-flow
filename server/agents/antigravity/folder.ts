/* The log does not name the project of a conversation, but the paths its tools touched do. */
import os from 'node:os';
import path from 'node:path';
import { exists } from '../shared/files.ts';
import type { Json } from '../shared/json.ts';
import { argumentsOf } from './parser.ts';

const PATHS = ['Cwd', 'TargetFile', 'AbsolutePath', 'DirectoryPath', 'SearchPath', 'SearchDirectory'];

/** The repository around the first path that is inside one; failing that, where the first command ran. */
export async function folderFrom(steps: Json[], dataDir: string): Promise<string | null> {
  const calls = steps.flatMap((s) => (s.tool_calls ?? []).map(argumentsOf));
  for (const args of calls) {
    for (const name of PATHS) {
      const file = args[name];
      if (typeof file !== 'string' || !path.isAbsolute(file) || file.startsWith(dataDir)) continue;
      const repository = await repositoryOf(file);
      if (repository) return repository;
    }
  }
  return calls.find((args) => typeof args.Cwd === 'string')?.Cwd ?? null;
}

async function repositoryOf(file: string): Promise<string | null> {
  for (let folder = file; folder !== path.dirname(folder) && folder !== os.homedir(); folder = path.dirname(folder)) {
    if (await exists(path.join(folder, '.git'))) return folder;
  }
  return null;
}
