import type { FlowExecutionStatus } from "@powerloom/db";
import type { RunScope } from "@/models/RunScope";

/** What still moves stays open; a finished run folds to its header line. The one execution a scope asks for is open. */
export function isOpenByDefault(status: FlowExecutionStatus, scope: RunScope | null): boolean {
  return scope?.kind === "execution" || status === "running";
}

/** A folded block's count: "2 steps" when all are done, else "1 of 2 steps". */
export function stepsSummary(progress: { done: number; total: number }): string {
  const noun = progress.total === 1 ? "step" : "steps";

  return progress.done === progress.total ? `${progress.total} ${noun}` : `${progress.done} of ${progress.total} ${noun}`;
}

/** The execution's badge: "waits for you" in amber while a human task of it is open, else its status. */
export function executionBadge(status: FlowExecutionStatus, waitsOnYou: boolean): { tone: string; label: string } {
  return waitsOnYou ? { tone: "waits", label: "waits for you" } : { tone: status, label: status };
}
