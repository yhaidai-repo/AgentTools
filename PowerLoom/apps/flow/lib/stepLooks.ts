import type { FlowExecutionStep, FlowStepStatus } from "@powerloom/core/src/models/FlowExecutionStep";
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

/** Done steps over the steps the execution reaches (every one but the skipped and the optional ones nobody called). */
export function executionProgress(steps: readonly Pick<FlowExecutionStep, "status">[]): { done: number; total: number } {
  const reached = steps.filter((step) => step.status !== "skipped" && !isOptionalNotCalled(step.status));

  return { done: reached.filter((step) => isStepDone(step.status)).length, total: reached.length };
}

export function progressPercent(progress: { done: number; total: number }): number {
  return progress.total === 0 ? 0 : Math.round((progress.done / progress.total) * 100);
}
