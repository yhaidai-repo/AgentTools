import type { ExecutionAttention } from "@powerloom/core/src/models/ExecutionAttention";
import type { ExecutionBadge } from "@/models/ExecutionBadge";
import type { ExecutionView } from "./views";
import { taskUrl } from "./webUrl";

type StatusFacts = Pick<ExecutionView, "status" | "attention">;

const RUNNING: ExecutionBadge = { tone: "running", label: "running" };

/**
 * The pill of an execution (user decision 2026-11-11: a blocked execution is not shown as running). While the stored status
 * is running: running when an agent works or can start, else "waits for you" (linked to the person's task) when one is
 * open, else "blocked" with the dispatcher's reasons on hover, or "stalled" when open work has no run, no start and no reason (KI-013). An execution that is over keeps its status.
 */
export function executionStatusBadge(execution: StatusFacts): ExecutionBadge {
  if (execution.status !== "running") {
    return { tone: execution.status, label: execution.status };
  }

  return runningBadge(execution.attention);
}

function runningBadge(attention: ExecutionAttention): ExecutionBadge {
  if (attention.runInProgress || attention.startable) {
    return RUNNING;
  }

  if (attention.waitingForItemId !== null) {
    return { tone: "waits", label: "waits for you", title: `Waiting for you: ${attention.waitingForItemId}`, href: taskUrl(attention.waitingForItemId) };
  }

  if (attention.isStalled) {
    return { tone: "blocked", label: "stalled", title: "No agent is running and nothing can start" };
  }

  return attention.heldReasons.length > 0 ? { tone: "blocked", label: "blocked", title: attention.heldReasons.join("; ") } : RUNNING;
}
