export type Stage = 'planning' | 'investigation' | 'reproduction' | 'development' | 'testing' | 'delivery' | 'done';

/** The common steps, or the id of a team's own one from rules.json. */
export type TestKind = 'types' | 'lint' | 'unit' | 'build' | 'browser' | (string & {});
export type TestResult = 'passed' | 'failed' | 'running' | 'ran';

export type EvType =
  | 'prompt'
  | 'reply'
  | 'plan'
  | 'read'
  | 'probe'
  | 'browser'
  | 'edit'
  | 'test'
  | 'command'
  | 'agent'
  | 'commit'
  | 'push'
  | 'pr'
  | 'merge'
  | 'jira_create'
  | 'jira_update'
  | 'jira_status'
  | 'jira_seen'
  | 'question'
  | 'wrapup'
  | 'error'
  | 'interrupt';

/** One fact extracted from a transcript. */
export interface Ev {
  id: string;
  at: number;
  type: EvType;
  text: string;
  /** Jira keys from structured sources (Jira tools). */
  keys?: string[];
  /** Keys seen in loose text; only trusted when the prefix is known. */
  candidates?: string[];
  branch?: string;
  kinds?: TestKind[];
  result?: TestResult;
  /** Kinds that failed, when one command ran several. */
  failedKinds?: TestKind[];
  detail?: string;
  url?: string;
  status?: string;
  summary?: string;
  options?: string[];
  answered?: boolean;
  subagent?: boolean;
}

export interface ChecklistItem {
  content: string;
  status: 'pending' | 'in_progress' | 'completed';
}

/** What an agent tells about a session besides its conversation. All optional: each one records what it can. */
export interface AgentStatus {
  /** When the last turn ended; without it the last reply is used. */
  turnEndedAt?: number;
  /** When the person last looked at the session, in the agent itself. */
  seenAt?: number;
  error?: { text: string; at: number };
  /** The agent's own reading that it cannot go on without the person. */
  blocked?: { text: string; at: number };
}

export interface SessionRef {
  /** Unique across agents and saved in the settings: prefixed with the agent, except for Claude. */
  id: string;
  agent: string;
  /** The id the agent itself uses, which resuming and sending need. */
  nativeId: string;
  /** For adapters that serve more than one agent. */
  agentName?: string;
  title: string;
  cwd: string;
  projectId: string;
  projectName: string;
  archived: boolean;
  forkedFrom?: string;
  createdAt: number;
  lastActivityAt: number;
  /** What the adapter reads the conversation from; nothing else looks at it. */
  source?: string;
  model?: string;
  status?: AgentStatus;
}

/** The agent of a session and what can be done with it, as the screen needs to know. */
export interface AgentInfo {
  id: string;
  name: string;
  /** Text of the button that takes you to the session, when there is a way. */
  open: string | null;
  newSession: boolean;
  send: boolean;
}

export interface LiveInfo {
  running: boolean;
  status: string;
  statusAt: number;
}

export interface Evidence {
  at: number;
  text: string;
}

export interface TestState {
  /** Only for a team's own step; the screen knows the names of the common ones. */
  label?: string;
  result: TestResult;
  at: number;
  command: string;
  detail: string;
  stale: boolean;
}

export interface PrRef {
  url: string;
  label: string;
}

export interface WorkSummary {
  stage: Stage | null;
  stageAt: number;
  reached: Partial<Record<Stage, Evidence>>;
  tests: Partial<Record<TestKind, TestState>>;
  reproduction: 'reproduced' | 'not_reproduced' | 'attempted' | null;
  jiraCreated: boolean;
  jiraUpdates: number;
  jiraStatus: string | null;
  jiraSummary: string | null;
  committed: boolean;
  pushed: boolean;
  prs: PrRef[];
  merged: boolean;
  lastAt: number;
}

export interface Attention {
  kind: 'question' | 'plan' | 'decision' | 'blocked' | 'error' | 'permission';
  text: string;
  options: string[];
  at: number;
}

export type SessionState = 'needs_you' | 'error' | 'working' | 'unseen' | 'idle';

export interface SessionView {
  id: string;
  agent: AgentInfo;
  /** A terminal command that continues the session, when the agent has one. */
  resume: string | null;
  title: string;
  projectId: string;
  projectName: string;
  cwd: string;
  branch: string | null;
  model: string | null;
  forkedFrom: string | null;
  running: boolean;
  state: SessionState;
  attention: Attention | null;
  activity: string | null;
  lastPrompt: string | null;
  lastPromptAt: number;
  lastReply: string | null;
  recap: string | null;
  checklist: ChecklistItem[];
  work: WorkSummary;
  taskIds: string[];
  currentTaskId: string | null;
  lastActivityAt: number;
}

export interface TaskView {
  id: string;
  key: string | null;
  branch: string | null;
  title: string;
  projectIds: string[];
  projectName: string;
  sessionIds: string[];
  column: Column;
  work: WorkSummary;
  manualDone: boolean | null;
}

export type Column = 'backlog' | 'planning' | 'investigation' | 'development' | 'testing' | 'delivery' | 'done';

export interface TimelineItem {
  at: number;
  sessionId: string;
  taskId: string | null;
  type: EvType;
  text: string;
  result?: TestResult;
  url?: string;
}

export type SendMode = 'plan' | 'acceptEdits' | 'auto';

/** A request sent to a session in the background. */
export interface Run {
  id: string;
  sessionId: string;
  prompt: string;
  mode: SendMode;
  fork: boolean;
  status: 'running' | 'done' | 'failed' | 'cancelled';
  output: string;
  startedAt: number;
  /** The session a fork wrote in. */
  newSessionId?: string;
}

export interface State {
  sessions: SessionView[];
  tasks: TaskView[];
  timeline: TimelineItem[];
}

/** What the browser receives on every update. */
export interface Snapshot extends State {
  runs: Run[];
  loading: { done: number; total: number };
  order: string[];
  manual: boolean;
  configured: boolean;
}

export interface Selection {
  /** Project ids whose sessions are all followed, including new ones. */
  projects: string[];
  sessions: string[];
  excluded: string[];
  /** Sessions whose forks (current and future) are followed too. */
  followForks: string[];
}

export interface CatalogSession {
  id: string;
  /** Name of the agent, when it is not Claude Code. */
  agent: string | null;
  title: string;
  projectId: string;
  projectName: string;
  forkedFrom: string | null;
  archived: boolean;
  running: boolean;
  lastActivityAt: number;
  tracked: boolean;
}

/** Everything that can be followed, and what is followed now. */
export interface CatalogView {
  sessions: CatalogSession[];
  selection: Selection;
}
