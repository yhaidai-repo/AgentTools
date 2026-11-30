import type { FlowExecutionStep, FlowStepStatus } from "@powerloom/core/src/models/FlowExecutionStep";
import type { ExecutionProgress } from "@/models/ExecutionProgress";
import { isOptionalNotCalled } from "./optionalSteps";

// How a step is coloured on the canvas and in the tables: the task statuses fold into seven tones; a step no caller called is as muted as a skipped one.
export const STEP_TONES = ["pending", "skipped", "open", "running", "done", "blocked", "cancelled"] as const;

export type StepTone = typeof STEP_TONES[number];

const TONES: Record<FlowStepStatus, StepTone> = {
  pending: "pending",
  skipped: "skipped",
  "optional-not-called": "skipped",
  open: "open",
  draft: "open",
  "in-progress": "running",
  done: "done",
  answered: "done",
  final: "done",
  blocked: "blocked",
  cancelled: "cancelled",
  dismissed: "cancelled",
  superseded: "cancelled",
  deleted: "cancelled",
};

export function stepTone(status: string): StepTone {
  return TONES[status as FlowStepStatus] ?? "open";
}

const FAILED_OUTCOMES: readonly string[] = ["failed", "budget-exceeded", "gate-rejected", "timeout", "aborted", "max-turns"];

/** How a run's outcome is coloured: running, done, failed, or open (a usage limit held it; it starts again after the reset, no failure). */
export function runTone(outcome: string): StepTone | "failed" {
  if (outcome === "running") {
    return "running";
  }

  if (outcome === "rate-limited") {
    return "open";
  }

  return FAILED_OUTCOMES.includes(outcome) ? "failed" : "done";
}

// A step counts as done when its task is settled well (done, answered, final).
export function isStepDone(status: string): boolean {
  return stepTone(status) === "done";
}

/** A step no agent has started yet: its task waits for an agent (or is not created yet). */
export function isStepUnstarted(status: string): boolean {
  const tone = stepTone(status);

  return tone === "pending" || tone === "open";
}

/** Done steps over the steps the execution reaches (every one but the skipped and the optional ones nobody called); those are drawn but counted apart, as `notCounted`, so a page can say "2 skipped" beside "0 of 2". */
export function executionProgress(steps: readonly Pick<FlowExecutionStep, "status">[]): ExecutionProgress {
  const reached = steps.filter((step) => step.status !== "skipped" && !isOptionalNotCalled(step.status));
  const progress = { done: reached.filter((step) => isStepDone(step.status)).length, total: reached.length };

  return steps.length === reached.length ? progress : { ...progress, notCounted: steps.length - reached.length };
}

export const NOT_COUNTED_HINT = "Steps the flow did not reach (skipped) and optional steps no agent called are drawn, but not counted.";

/** "2 skipped": the steps that are drawn but not in the count of steps; null where every drawn step counts. */
export function notCountedNote(progress: ExecutionProgress): string | null {
  return progress.notCounted ? `${progress.notCounted} skipped` : null;
}

export function progressPercent(progress: Pick<ExecutionProgress, "done" | "total">): number {
  return progress.total === 0 ? 0 : Math.round((progress.done / progress.total) * 100);
}
