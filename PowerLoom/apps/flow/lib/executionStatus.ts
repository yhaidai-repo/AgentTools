import type { ExecutionAttention } from "@powerloom/core/src/models/ExecutionAttention";
import type { ExecutionBadge } from "@/models/ExecutionBadge";
import type { ExecutionView } from "./views";
import { taskUrl } from "./webUrl";

type StatusFacts = Pick<ExecutionView, "status" | "attention">;

const RUNNING: ExecutionBadge = { tone: "running", label: "running" };
const STARTING: ExecutionBadge = { tone: "running", label: "starting", title: "An agent got the task; its run is starting" };
const QUEUED: ExecutionBadge = { tone: "queued", label: "queued", title: "Ready; waits for a free agent slot" };

/**
 * The pill of an execution (user decision 2026-11-11: a blocked execution is not shown as running). While the stored status
 * is running: running when an agent works, starting while an agent has just got a task and its run is not active yet, queued when work can start but no agent slot is free, else "waits for you"
 * (linked to the person's task) when one is open, else "blocked" with the dispatcher's reasons on hover, or "stalled" when open work has no run, no start and no reason (KI-013). An execution that is over keeps its status.
 */
export function executionStatusBadge(execution: StatusFacts): ExecutionBadge {
  if (execution.status !== "running") {
    return { tone: execution.status, label: execution.status };
  }

  return runningBadge(execution.attention);
}

function runningBadge(attention: ExecutionAttention): ExecutionBadge {
  if (attention.runInProgress) {
    return RUNNING;
  }

  if (attention.isStarting) {
    return STARTING;
  }

  if (attention.startable) {
    return QUEUED;
  }

  if (attention.waitingForItemId !== null) {
    return { tone: "waits", label: "waits for you", title: `Waiting for you: ${attention.waitingForItemId}`, href: taskUrl(attention.waitingForItemId) };
  }

  if (attention.isStalled) {
    return { tone: "blocked", label: "stalled", title: "No agent is running and nothing can start" };
  }

  return attention.heldReasons.length > 0 ? { tone: "blocked", label: "blocked", title: attention.heldReasons.join("; ") } : RUNNING;
}
