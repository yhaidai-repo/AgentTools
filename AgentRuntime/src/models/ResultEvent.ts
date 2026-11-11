import type { EventBase } from "./EventBase";
import type { RunEndReason } from "./RunEndReason";

export interface ResultEvent extends EventBase {
  type: "result";
  reason: RunEndReason;
  turns: number;
  durationMs: number;
  /** Cost the provider reported, if any; budgets use AgentUsage's own calculation. */
  providerCostUsd: number | null;
  message: string | null;
  /** When the provider says its usage limit ends, if the error named a time; only on a rate-limited run. */
  resetsAt?: Date | null;
  /** False when a started provider request ended without complete measured usage. */
  usageComplete?: boolean;
  /** True when the provider explicitly refused the run (a usage limit or the login) before any model activity (no item, reasoning or turn result came back): nothing was spent. Not set for a run we stopped, or one a 5xx or a dropped stream ended. */
  refusedBeforeModel?: boolean;
}
