import type { PipelineStatus, ReviewState } from "@powerloom/core";
import type { TaskLike } from "@powerloom/core/src/models/TaskLike";
import { stageClass, stageLabel } from "../pbi/pipelineStages";
import type { WorkStatus } from "../models/WorkStatus";
import type { WorkTone } from "../models/WorkTone";
import { outcomeDot } from "./runOutcomes";
import { taskState } from "./taskLooks";

// The status pill of each kind of work item (headers standard, user decision 2026-11-28): today's words, shared tones.

const STAGE_TONES: Record<string, WorkTone> = {
  "stage-new": "neutral",
  "stage-progress": "running",
  "stage-human": "attention",
  "stage-dev": "active",
  "stage-done": "good",
  "stage-stale": "off",
  "stage-closed": "off",
};

const TASK_TONES: Record<string, WorkTone> = {
  "task-wait": "attention",
  "task-held": "off",
  "task-run": "running",
  "task-open": "active",
  "task-done": "good",
  "task-off": "off",
};

const DOT_TONES: Record<string, WorkTone> = {
  running: "running",
  ok: "good",
  warn: "attention",
  error: "bad",
  off: "off",
};

const OUTCOME_LABELS: Record<string, string> = {
  success: "Succeeded",
  "no-op": "No change",
};

const EXECUTION_TONES: Record<string, WorkTone> = {
  running: "running",
  queued: "active",
  waits: "attention",
  blocked: "attention",
  done: "good",
  failed: "bad",
  cancelled: "off",
};

const REVIEW_STATUSES: Record<ReviewState, WorkStatus> = {
  "not reviewed": { tone: "neutral", label: "Not reviewed" },
  queued: { tone: "active", label: "Queued" },
  reviewing: { tone: "running", label: "Reviewing" },
  reviewed: { tone: "good", label: "Reviewed" },
  failed: { tone: "bad", label: "Failed" },
};

export function pbiWorkStatus(status: PipelineStatus): WorkStatus {
  return { tone: STAGE_TONES[stageClass(status)], label: stageLabel(status) };
}

export function taskWorkStatus(task: TaskLike, isCoordinatorHandOff = false): WorkStatus {
  const state = taskState(task, isCoordinatorHandOff);

  return { tone: TASK_TONES[state.tone], label: state.label };
}

export function runWorkStatus(outcome: string): WorkStatus {
  const label = OUTCOME_LABELS[outcome] ?? outcome.replaceAll("-", " ");

  return { tone: DOT_TONES[outcomeDot(outcome)], label };
}

/** Takes the Flow app's execution badge; a waiting one is worded as the person's turn, and keeps its reason and link. */
export function executionWorkStatus(badge: Omit<WorkStatus, "tone"> & { tone: string }): WorkStatus {
  const label = badge.tone === "waits" ? "Waiting on you" : badge.label;

  return { ...badge, tone: EXECUTION_TONES[badge.tone] ?? "neutral", label };
}

/** A closed review reads as closed whatever its last state. */
export function reviewWorkStatus(state: ReviewState, isClosed: boolean): WorkStatus {
  return isClosed ? { tone: "off", label: "Closed" } : REVIEW_STATUSES[state];
}

/** A paused agent doesn't run even while switched on, so paused wins. */
export function agentWorkStatus(enabled: boolean, paused: boolean): WorkStatus {
  if (paused) {
    return { tone: "attention", label: "Paused" };
  }

  return enabled ? { tone: "good", label: "On" } : { tone: "off", label: "Off" };
}
