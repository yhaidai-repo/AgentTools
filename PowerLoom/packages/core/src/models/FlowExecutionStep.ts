import type { localItem } from "@powerloom/db";

/** A step with no task whose node only optional calls lead to, while every caller is done and none called it: nothing is going to start it. */
export const OPTIONAL_NOT_CALLED = "optional-not-called";

export type FlowStepStatus = typeof localItem.$inferSelect["status"] | "pending" | "skipped" | typeof OPTIONAL_NOT_CALLED;

// One agent node of an execution and the task that stands for it (PowerLoom Flow phase 2; the backend's FlowStepView):
// the task's status, or "pending" while the execution runs without one, "skipped" once it finished without. A worker of an
// orchestrated flow without a task is "skipped" from the start: the execution doesn't wait for it. A node only optional calls lead to
// is "optional-not-called" instead of "pending" once every caller is done (the backend's FlowSteps.OptionalNotCalled).
export interface FlowExecutionStep {
  nodeId: string;
  itemId: string | null;
  status: FlowStepStatus;
  runs: number;
  /** The task's latest run, for a link to its page; null without a run (the Flow app's read; the API view has none). */
  lastRunId: number | null;
  agent: string;
  kind: string;
  /** The round of the step's task, for a node in a loop; left out otherwise. */
  round?: number;
  /** The task is open again after a failed run, or held with a reason (the Flow app's read: the API view has none); left out otherwise. */
  hasFailed?: boolean;
  /** The review (a person's task of the execution) the step's task waits behind while that review is open; left out otherwise. The Flow app's read: the API view has none. */
  awaitsApproval?: string;
  /** The dispatcher's reasons for holding the step's task; left out while it isn't held. The Flow app's read. */
  heldBy?: string[];
  /** The open questions and human tasks the step's task waits for (its dependsOn and the dispatcher's "Waiting for …" holds name them), by id; left out while none. The Flow app's read. */
  waitsOnPeople?: string[];
  /** The agent tasks the step's task waits for (its open dependencies that are not a person's), by id; left out while none. The Flow app's read. */
  waitsOnTasks?: string[];
  /** The open person items drawn on this step, by id: those its task (or a task under it) asked, and those it waits for that no step asked (core's withPersonItemsShown); left out while none. The Flow app's read. */
  personItemsShown?: string[];
}
