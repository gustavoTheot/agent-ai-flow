/* Requests sent in the background: together with shared/launch.ts, the only places where the Torre acts instead of
   just reading. */
import { type ChildProcess, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import type { Run, SendMode, SessionRef } from '../types.ts';
import type { SendSupport } from './agent.ts';

const OUTPUT_LIMIT = 20_000;
export const SEND_MODES: readonly SendMode[] = ['plan', 'acceptEdits', 'auto'];

export class Runs extends EventEmitter {
  private runs = new Map<string, Run>();
  private children = new Map<string, ChildProcess>();

  list(): Run[] {
    return [...this.runs.values()].sort((a, b) => b.startedAt - a.startedAt).slice(0, 20);
  }

  busy(sessionId: string): boolean {
    return [...this.runs.values()].some((r) => r.sessionId === sessionId && r.status === 'running');
  }

  start(input: { send: SendSupport; ref: SessionRef; prompt: string; mode: SendMode; fork: boolean }): Run {
    const { send, ref, mode, fork } = input;
    const run: Run = {
      id: randomUUID(),
      sessionId: ref.id,
      prompt: input.prompt,
      mode,
      fork,
      status: 'running',
      output: '',
      startedAt: Date.now(),
    };
    this.runs.set(run.id, run);

    const { program, args, env } = send.command(ref, { mode, fork });
    const child = spawn(program, args, { cwd: ref.cwd, env });
    this.children.set(run.id, child);

    const append = (text: string) => {
      run.output = (run.output + text).slice(-OUTPUT_LIMIT);
      this.emit('change');
    };
    let pending = '';
    let errors = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      const lines = (pending + chunk).split('\n');
      pending = lines.pop() ?? '';
      for (const line of lines) {
        const read = send.read(line);
        if (read.sessionId && run.fork) run.newSessionId = read.sessionId;
        if (read.failed) run.status = 'failed';
        if (read.text) append(read.text);
      }
    });
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (errors = (errors + chunk).slice(-2000)));

    const finish = (ok: boolean, message?: string) => {
      this.children.delete(run.id);
      if (run.status === 'running') run.status = ok ? 'done' : 'failed';
      if (!ok && message) append(`\n${message}`);
      this.emit('change');
    };
    child.once('error', (error) => finish(false, `Não consegui iniciar o ${path.basename(program)}: ${error.message}`));
    child.once('close', (code) => finish(code === 0, errors.trim()));
    child.stdin.on('error', () => {});
    // The prompt goes through stdin so it is never parsed as a command line option.
    child.stdin.end(input.prompt);
    this.emit('change');
    return run;
  }

  cancel(id: string): boolean {
    const child = this.children.get(id);
    const run = this.runs.get(id);
    if (!child || !run) return false;
    run.status = 'cancelled';
    child.kill('SIGTERM');
    this.emit('change');
    return true;
  }

  stop(): void {
    for (const id of [...this.children.keys()]) this.cancel(id);
  }
}
