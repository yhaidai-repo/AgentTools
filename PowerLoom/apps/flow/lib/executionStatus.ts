import { executionBadge } from "./blockLooks";
import { runningRunsOf } from "./executionRuns";
import type { ExecutionView } from "./views";

type StatusFacts = Pick<ExecutionView, "status" | "runs" | "waitsOnYou">;

/** The pill of an execution: "waits for you" while it runs, no agent works and a person's task is open, else its stored status. */
export function executionStatusBadge(execution: StatusFacts): { tone: string; label: string } {
  return executionBadge(execution.status, waitsForYou(execution));
}

function waitsForYou(execution: StatusFacts): boolean {
  return execution.status === "running" && execution.waitsOnYou && runningRunsOf(execution.runs).length === 0;
}
