import { formatDuration } from "@powerloom/ui";
import type { CardTone } from "@/models/CardTone";
import type { RunDotsView } from "@/models/RunDotsView";
import type { StepCardLook } from "@/models/StepCardLook";
import { isOptionalNotCalled, OPTIONAL_NOT_CALLED_WORDS } from "./optionalSteps";
import { uncalledWorkerWords } from "./orchestratedSteps";
import { hasLiveSession, liveSessionWords } from "./runCountWords";
import { stepTone } from "./stepLooks";
import type { ExecutionView, RunView } from "./views";

// How an execution card on the Executions page looks: each step card's tone, status line and dots.

/** A step card shows this many of its latest runs; the earlier ones fold into "+N". */
export const MAX_RUN_DOTS = 3;

const STEP_WORDS: Record<CardTone, string> = {
  pending: "not started",
  open: "queued",
  running: "running",
  done: "done",
  skipped: "skipped",
  blocked: "blocked",
  cancelled: "cancelled",
  failed: "failed",
};

const DIMMED_TONES: readonly CardTone[] = ["pending", "open", "skipped"];

// A step whose output waits for a person's approval is where the execution stands, so it reads so and is not dimmed.
const APPROVAL_WORDS = "waits for approval";

/**
 * A step card's look from its step's status (undefined while the step has no task yet), its runs, whether its output waits for approval
 * and whether it is a worker of an orchestrated flow without a task.
 */
export function stepCardLook(stepStatus: string | undefined, executionStatus: ExecutionView["status"], runs: readonly RunView[], awaitsApproval = false, isUncalled = false): StepCardLook {
  const tone = stepCardTone(stepStatus, executionStatus);
  const waitsForApproval = awaitsApproval && executionStatus === "running";
  const words = waitsForApproval ? APPROVAL_WORDS : wordsOf(stepStatus, tone);
  const line = isUncalled ? uncalledWorkerWords(executionStatus) : stepLine(words, runs);

  return { tone, line, dimmed: !waitsForApproval && !isWhereItStands(tone, runs) && !hasLiveSession(runs) && DIMMED_TONES.includes(tone) };
}

function wordsOf(stepStatus: string | undefined, tone: CardTone): string {
  return isOptionalNotCalled(stepStatus) ? OPTIONAL_NOT_CALLED_WORDS : STEP_WORDS[tone];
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

// An open step that has run is where the execution stands (between runs, or held): it stays lit like a running one.
function isWhereItStands(tone: CardTone, runs: readonly RunView[]): boolean {
  return tone === "open" && runs.length > 0;
}

/** "done · 21m 41s": the step's words and the time its runs took, or the words alone before any run. */
function stepLine(words: string, runs: readonly RunView[]): string {
  if (runs.length === 0) {
    return words;
  }

  const duration = formatDuration(runs.reduce((sum, run) => sum + run.seconds, 0) * 1000);
  const sessions = liveSessionWords(runs);
  const hasOwnRuns = runs.some((run) => !run.isLiveSession);

  return [hasOwnRuns ? words : null, duration, sessions || null].filter(Boolean).join(" · ");
}

/** The latest runs as dots, oldest first, and how many earlier ones are left out. */
export function runDotsOf(runs: readonly RunView[], limit = MAX_RUN_DOTS): RunDotsView {
  return { shown: runs.slice(-limit), hidden: Math.max(0, runs.length - limit) };
}

/** "RUN-19 · success · 2m 12s". */
export function runDotTitle(run: Pick<RunView, "runId" | "outcome" | "seconds">): string {
  return `RUN-${run.runId} · ${run.outcome} · ${formatDuration(run.seconds * 1000)}`;
}
