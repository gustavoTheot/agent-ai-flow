/* Keeps the conversations of the followed sessions up to date and publishes a new state when something changes. */
import { EventEmitter } from 'node:events';
import type { Agent, SessionReader } from './agents/agent.ts';
import { createAgents, describe } from './agents/registry.ts';
import { loadSettings, type Settings, saveSettings, trackedSessions } from './config.ts';
import { MergeChecker } from './flow/merged.ts';
import type { LoadedSession } from './flow/session.ts';
import { sessionHistory } from './flow/timeline.ts';
import { buildState } from './flow/view.ts';
import type { LiveInfo, SessionRef, State, TimelineItem } from './types.ts';

const TICK_MS = 1_500;

export class Store extends EventEmitter {
  readonly agents = createAgents();
  /** Every session of every agent, followed or not. */
  sessions = new Map<string, SessionRef>();
  settings!: Settings;
  state: State = { sessions: [], tasks: [], timeline: [] };
  loading = { done: 0, total: 0 };
  private merges = new MergeChecker();
  private checkingMerges = false;
  private readers = new Map<string, SessionReader>();
  private listed = new Map<string, SessionRef[]>();
  private failures = new Set<string>();
  private live = new Map<string, LiveInfo>();
  private signature = '';
  private dirty = true;
  private running: Promise<void> | null = null;
  private timer: NodeJS.Timeout | null = null;
  private stopped = false;

  async start(): Promise<void> {
    this.settings = await loadSettings();
    await this.discover();
    const loop = async () => {
      await this.tick().catch((error) => console.error('Falha ao atualizar:', error));
      if (this.stopped) return;
      this.timer = setTimeout(loop, TICK_MS);
    };
    void loop();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
  }

  tracked(): SessionRef[] {
    return trackedSessions(this.settings, this.sessions);
  }

  agent(id: string): Agent | undefined {
    return this.agents.find((a) => a.id === id);
  }

  async update(change: (settings: Settings) => void): Promise<void> {
    change(this.settings);
    await saveSettings(this.settings);
    this.dirty = true;
    await this.tick();
  }

  tick(): Promise<void> {
    this.running ??= this.refresh().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async refresh(): Promise<void> {
    await this.discover();
    this.live = await this.openSessions();
    const tracked = this.tracked();

    const wanted = new Set(tracked.map((r) => r.id));
    for (const id of this.readers.keys()) {
      if (!wanted.has(id)) {
        this.readers.delete(id);
        this.dirty = true;
      }
    }

    const fresh = tracked.filter((r) => !this.readers.has(r.id));
    this.loading = { done: 0, total: fresh.length };
    for (const ref of tracked) {
      const isFresh = !this.readers.has(ref.id);
      if (await this.load(ref)) this.dirty = true;
      if (isFresh) {
        this.loading.done += 1;
        this.dirty = true;
        // Publish partial results while big histories are still being read.
        if (this.loading.done < this.loading.total) this.publish(tracked);
      }
    }
    this.loading = { done: 0, total: 0 };

    const signature = JSON.stringify([tracked.map((r) => [r.id, r.title, r.status, this.live.get(r.id)])]);
    if (this.dirty || signature !== this.signature) {
      this.signature = signature;
      this.publish(tracked);
    }
    this.checkMerges();
  }

  /** Asking git takes seconds on big repositories, so it never holds back the live updates. */
  private checkMerges(): void {
    if (this.checkingMerges) return;
    this.checkingMerges = true;
    void this.merges
      .check(this.state.tasks)
      .then((found) => (this.dirty ||= found))
      .finally(() => (this.checkingMerges = false));
  }

  /** An agent that fails to answer keeps what it had, and never holds back the others. */
  private async attempt<T>(what: string, task: () => Promise<T>, otherwise: T): Promise<T> {
    try {
      const value = await task();
      this.failures.delete(what);
      return value;
    } catch (error) {
      // Said once, not on every tick.
      if (!this.failures.has(what)) console.error(`Falha ao ler ${what}:`, error);
      this.failures.add(what);
      return otherwise;
    }
  }

  private async discover(): Promise<void> {
    for (const agent of this.agents) {
      const before = this.listed.get(agent.id) ?? [];
      this.listed.set(agent.id, await this.attempt(agent.name, () => agent.sessions(), before));
    }
    this.sessions = new Map([...this.listed.values()].flat().map((ref) => [ref.id, ref]));
  }

  private async openSessions(): Promise<Map<string, LiveInfo>> {
    const found = await Promise.all(
      this.agents.map((agent) => {
        const running = agent.running?.bind(agent);
        if (!running) return new Map<string, LiveInfo>();
        const own = this.listed.get(agent.id) ?? [];
        return this.attempt(`${agent.name}: sessões abertas`, () => running(own), new Map<string, LiveInfo>());
      }),
    );
    return new Map(found.flatMap((map) => [...map]));
  }

  private async load(ref: SessionRef): Promise<boolean> {
    const reader = this.readers.get(ref.id) ?? this.agent(ref.agent)?.reader();
    if (!reader) return false;
    this.readers.set(ref.id, reader);
    return this.attempt(`a sessão ${ref.id}`, () => reader.update(ref), false);
  }

  private loadedSession(ref: SessionRef): LoadedSession | null {
    const agent = this.agent(ref.agent);
    const reader = this.readers.get(ref.id);
    if (!agent || !reader) return null;
    return { ref, ...describe(agent, ref), main: reader.main(), subagents: reader.subagents() };
  }

  private publish(tracked: SessionRef[]): void {
    this.dirty = false;
    const loaded = tracked.flatMap((r) => this.loadedSession(r) ?? []);
    this.state = buildState(loaded, this.live, this.settings, this.merges.merged);
    this.emit('change');
  }

  history(id: string): TimelineItem[] {
    const ref = this.sessions.get(id);
    const session = ref && this.loadedSession(ref);
    return session ? sessionHistory(session) : [];
  }

  isRunning(ref: SessionRef): boolean {
    return this.live.has(ref.id);
  }
}
