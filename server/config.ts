/* What the user chose to follow, plus manual corrections. */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { TORRE_HOME } from './paths.ts';
import type { Selection, SessionRef } from './types.ts';

export interface Settings extends Selection {
  dismissed: Record<string, number>;
  done: Record<string, boolean>;
  /** The order the person gave to the cards of "Agora". */
  order: string[];
  /** True when the cards follow that order instead of urgency. */
  manual?: boolean;
}

const EMPTY: Settings = {
  projects: [],
  sessions: [],
  excluded: [],
  followForks: [],
  dismissed: {},
  done: {},
  order: [],
};
const file = path.join(TORRE_HOME, 'settings.json');

export async function loadSettings(): Promise<Settings> {
  try {
    return { ...structuredClone(EMPTY), ...JSON.parse(await readFile(file, 'utf8')) };
  } catch (error) {
    const { code, message } = error as NodeJS.ErrnoException;
    if (code !== 'ENOENT') console.warn(`Configuração ilegível em ${file}: ${message}`);
    return structuredClone(EMPTY);
  }
}

let writing: Promise<void> = Promise.resolve();

export function saveSettings(settings: Settings): Promise<void> {
  const body = JSON.stringify(settings, null, 2);
  writing = writing
    .catch(() => {})
    .then(async () => {
      await mkdir(TORRE_HOME, { recursive: true });
      await writeFile(`${file}.tmp`, body, { mode: 0o600 });
      await rename(`${file}.tmp`, file);
    });
  return writing;
}

export function trackedSessions(settings: Settings, sessions: Map<string, SessionRef>): SessionRef[] {
  const projects = new Set(settings.projects);
  const excluded = new Set(settings.excluded);
  const followForks = new Set(settings.followForks);
  const tracked = new Set(settings.sessions);

  for (const ref of sessions.values()) if (projects.has(ref.projectId) && !ref.archived) tracked.add(ref.id);

  const hasFollowedAncestor = (ref: SessionRef) => {
    const visited = new Set<string>();
    for (let parent = ref.forkedFrom; parent && !visited.has(parent); parent = sessions.get(parent)?.forkedFrom) {
      if (followForks.has(parent)) return true;
      visited.add(parent);
    }
    return false;
  };
  for (const ref of sessions.values()) if (!ref.archived && hasFollowedAncestor(ref)) tracked.add(ref.id);

  return [...tracked].filter((id) => !excluded.has(id)).flatMap((id) => sessions.get(id) ?? []);
}
