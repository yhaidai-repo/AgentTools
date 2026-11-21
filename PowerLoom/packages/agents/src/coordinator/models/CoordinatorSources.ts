import type { BudgetGuard } from "@agenttools/usage";
import type { SessionSlots } from "../../agentSessions/models/SessionSlots";
import type { RunUse } from "../../limits/models/RunUse";

// What execution_budget reads, each from the owner that enforces it: the daily budgets as the start check counts them, what
// the run has used of the turns and budget it is held to, and the runner's parallel slots.
export interface CoordinatorSources {
  /** The guard of the agent's and the shared daily budgets, over the usage store and the runner's active reservations. */
  guard: Pick<BudgetGuard, "snapshot">;
  /** The agent whose daily budgets apply to the run. */
  agentId: string;
  /** The run's turns and spend against the limits it is held to (an agent session's when the run is a worker's). */
  use: () => RunUse;
  /** The runner's slots; without them, or without a status, the runner's capacity is unknown. */
  slots: Pick<SessionSlots, "status"> | undefined;
}
