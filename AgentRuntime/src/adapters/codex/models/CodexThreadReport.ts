import type { CodexThreadEnd } from "./CodexThreadEnd";
import type { CodexTokenTotals } from "./CodexTokenTotals";

// What a spawned thread's (a sub-agent's) rollout tells of it so far.
export interface CodexThreadReport {
  /** The sub-agent's role or name (agent_role, agent_nickname, else the last part of agent_path); null when its first line names none. */
  name: string | null;
  /** The message it was spawned with: its first user message; null before the rollout holds one. */
  prompt: string | null;
  /** The model of its latest turn; null before its first turn. */
  model: string | null;
  totals: CodexTokenTotals | null;
  toolUses: number;
  startedAt: Date | null;
  /** Null while its latest task still works. */
  end: CodexThreadEnd | null;
}
