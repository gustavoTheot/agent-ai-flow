/* Launches the frameless native floating mini panel on macOS, compiling it on demand and caching the binary. */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TORRE_HOME } from '../server/paths.ts';

if (process.platform !== 'darwin') {
  console.error('O mini painel nativo está disponível apenas no macOS. No navegador, use o botão "Mini painel".');
  process.exit(1);
}

const port = Number(process.env.PORT) || 4680;
const url = `http://127.0.0.1:${port}/mini.html`;
const source = path.join(path.dirname(fileURLToPath(import.meta.url)), 'mini-mac.swift');
const binary = path.join(TORRE_HOME, 'torre-mini');

function needsBuild(): boolean {
  try {
    return statSync(source).mtimeMs > statSync(binary).mtimeMs;
  } catch {
    return true;
  }
}

if (needsBuild()) {
  mkdirSync(TORRE_HOME, { recursive: true });
  console.log('Compilando mini painel nativo...');
  execFileSync('swiftc', ['-O', source, '-o', binary, '-framework', 'AppKit', '-framework', 'WebKit'], {
    stdio: 'inherit',
  });
}

console.log(`Abrindo mini painel flutuante (${url})`);
const child = spawn(binary, [url], { stdio: 'inherit' });
child.on('exit', (code) => process.exit(code ?? 0));
