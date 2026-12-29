import os from 'node:os';
import path from 'node:path';

const home = os.homedir();
const xdgConfig = process.env.XDG_CONFIG_HOME || path.join(home, '.config');

function desktopRoot(): string {
  if (process.platform === 'darwin') return path.join(home, 'Library', 'Application Support', 'Claude');
  if (process.platform === 'win32')
    return path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'Claude');
  return path.join(xdgConfig, 'Claude');
}

export const CLAUDE_DIR = process.env.CLAUDE_CONFIG_DIR || path.join(home, '.claude');
export const PROJECTS_DIR = path.join(CLAUDE_DIR, 'projects');
export const REGISTRY_DIR = path.join(CLAUDE_DIR, 'sessions');
export const DESKTOP_DIR = process.env.TORRE_DESKTOP_DIR || path.join(desktopRoot(), 'claude-code-sessions');
export const TORRE_HOME = process.env.TORRE_HOME || path.join(xdgConfig, 'torre');

/* Where the other agents keep their data; the variables exist for tests and for unusual installations. */
export const CURSOR_DIR = process.env.TORRE_CURSOR_DIR || path.join(home, '.cursor');
export const CODEX_DIR = process.env.CODEX_HOME || path.join(home, '.codex');
const GEMINI_DIR = process.env.TORRE_GEMINI_DIR || path.join(home, '.gemini');
export const ANTIGRAVITY_APP_DIR = path.join(GEMINI_DIR, 'antigravity');
export const ANTIGRAVITY_CLI_DIR = path.join(GEMINI_DIR, 'antigravity-cli');
/** Any agent can write its sessions here, in the format of docs/AGENTES.md. */
export const OPEN_DIR = path.join(TORRE_HOME, 'sessions');
