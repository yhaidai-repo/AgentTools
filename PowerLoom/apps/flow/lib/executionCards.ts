import { formatDuration } from "@powerloom/ui";
import type { CardTone } from "@/models/CardTone";
import type { ProgressBarView } from "@/models/ProgressBarView";
import type { RunDotsView } from "@/models/RunDotsView";
import type { StepCardLook } from "@/models/StepCardLook";
import { progressPercent, stepTone } from "./stepLooks";
import type { ExecutionView, RunView } from "./views";

// How an execution card on the Executions page looks: its progress bar, and each step card's tone, status line and dots.

/** A step card shows this many of its latest runs; the earlier ones fold into "+N". */
export const MAX_RUN_DOTS = 5;

const STEP_WORDS: Record<CardTone, string> = {
  pending: "waiting",
  open: "waiting",
  running: "running",
  done: "done",
  skipped: "skipped",
  blocked: "blocked",
  cancelled: "cancelled",
  failed: "failed",
};

const DIMMED_TONES: readonly CardTone[] = ["pending", "open", "skipped"];

export function progressBarOf(view: Pick<ExecutionView, "status" | "progress">): ProgressBarView {
  return { percent: progressPercent(view.progress), tone: barTone(view.status) };
}

function barTone(status: ExecutionView["status"]): ProgressBarView["tone"] {
  if (status === "running") {
    return "running";
  }

  return status === "done" ? "done" : "dim";
}

/** A step card's look from its step's status (undefined while the step has no task yet) and its runs. */
export function stepCardLook(stepStatus: string | undefined, executionStatus: ExecutionView["status"], runs: readonly RunView[]): StepCardLook {
  const tone = stepCardTone(stepStatus, executionStatus);

  return { tone, line: stepLine(tone, runs), dimmed: DIMMED_TONES.includes(tone) };
}

/** A cancelled step of an execution that was not cancelled failed it; what an execution that is over left unstarted did not happen. */
export function stepCardTone(stepStatus: string | undefined, executionStatus: ExecutionView["status"]): CardTone {
  const tone = stepStatus === undefined ? "pending" : stepTone(stepStatus);

  if (tone === "cancelled") {
    return executionStatus === "cancelled" ? "cancelled" : "failed";
  }

  return isUnreached(tone, executionStatus) ? "skipped" : tone;
}

function isUnreached(tone: CardTone, executionStatus: ExecutionView["status"]): boolean {
  return executionStatus !== "running" && (tone === "pending" || tone === "open");
}

/** "done · 21m 41s": the step's word and the time its runs took, or "waiting" before any run. */
function stepLine(tone: CardTone, runs: readonly RunView[]): string {
  const word = STEP_WORDS[tone];

  if (runs.length === 0) {
    return word;
  }

  return `${word} · ${formatDuration(runs.reduce((sum, run) => sum + run.seconds, 0) * 1000)}`;
}

/** The latest runs as dots, oldest first, and how many earlier ones are left out. */
export function runDotsOf(runs: readonly RunView[], limit = MAX_RUN_DOTS): RunDotsView {
  return { shown: runs.slice(-limit), hidden: Math.max(0, runs.length - limit) };
}

/** "RUN-19 · success · 2m 12s". */
export function runDotTitle(run: Pick<RunView, "runId" | "outcome" | "seconds">): string {
  return `RUN-${run.runId} · ${run.outcome} · ${formatDuration(run.seconds * 1000)}`;
}
