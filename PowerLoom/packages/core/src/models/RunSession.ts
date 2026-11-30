import type { RunSessionCostShare } from "./RunSessionCostShare";
import type { RunSessionKind } from "./RunSessionKind";
import type { RunSessionStatus } from "./RunSessionStatus";
import type { RunSessionUsage } from "./RunSessionUsage";

/** One session of a run read from its trace: the main session, or a sub-session hung under the call that started it. */
export interface RunSession {
  id: string;
  /** The session that made the starting call; null for the main session. */
  parentId: string | null;
  /** The parent's tool call that started the session (a sub-session's id is that call's id); null for the main session. */
  callId: string | null;
  kind: RunSessionKind;
  /** The sub-agent's type (`gsd-planner`); null for the main session and a background task. */
  name: string | null;
  description: string;
  /** What the session was asked: the prompt of the Agent call that started it, cut; null for a background task and for a call that carried none. */
  ask: string | null;
  /** The whole prompt of that call as sent (tags and line breaks kept, cut at a large limit), for the "Show full prompt" fold; null when `ask` is. */
  fullAsk: string | null;
  /** The model its replies named; null before its first reply and in traces from before it was recorded. */
  model: string | null;
  /** The model as people read it, from the catalog: filled by the server (labelSessionModels), since importing the catalog (@agenttools/config) into the browser bundle pulls in Node modules; null until then. */
  modelLabel: string | null;
  /** A sub-agent's share of the run's recorded cost (the SDK books its spend only into the run's total). Filled by the server (splitRunCostBySession); null without a recorded run cost or a model, and for a background task. */
  costShare: RunSessionCostShare | null;
  background: boolean | null;
  /** 0 for the main session, 1 for its sub-sessions, and so on. */
  depth: number;
  startedAt: Date | null;
  endedAt: Date | null;
  status: RunSessionStatus;
  /** What the session said it did when it ended. */
  summary: string | null;
  usage: RunSessionUsage;
  eventCount: number;
}
