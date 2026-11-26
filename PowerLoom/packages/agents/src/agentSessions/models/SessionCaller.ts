import type { AgentDefinition } from "@agenttools/config";
import type { FlowWorkerRule } from "../../flowWorkers/models/FlowWorkerRule";

// The run that asks: its agent (whose Config holds the grants and limits), its id and what is left of its budget.
export interface SessionCaller {
  agent: AgentDefinition;
  runId: number;
  /** What the caller's per-run budget still allows; Infinity when it has no cap. */
  remainingBudgetUsd(): number;
  /** Counts an agent session's cost in the caller's budget. */
  addSpend(usd: number): void;
  /** The caller's Stop: it ends an agent session in progress too. */
  stop?: AbortSignal;
  /** Set in an orchestrated flow: its edges say whom the run may message, instead of the Config. */
  flowRules?: FlowWorkerRule[] | null;
  /** Asks the user to approve a worker whose rule needs it, and says why nothing is sent now. */
  askApproval?: (workerId: string, message: string) => Promise<string>;
}
