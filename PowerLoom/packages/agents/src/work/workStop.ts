import type { ToolPolicyCall, ToolPolicyDecision } from "@agenttools/runtime";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import type { WorkStop } from "./models/WorkStop";
import { isGsdStep } from "./gsdStep";

const SUBAGENT_TOOL = "Agent";

type Refusal = Extract<ToolPolicyDecision, { allow: false }>;

// Once a run hands off what ends its work (a blocking question; for implementation also the plan back to planning), its
// GSD step and every sub-agent are refused: the work waits for the answer or the new plan anyway, yet run 7006
// (2026-11-19) asked at minute 5 and spent 85 more minutes and most of its budget planning around the question. Reads,
// notes and further hand-offs stay open.
export function workStopRefusal(call: ToolPolicyCall, tasks: readonly CreatedTask[], stop: WorkStop): Refusal | null {
  if (!isStoppedStep(call, stop.step) || !tasks.some(stop.endsWork)) {
    return null;
  }

  return { allow: false, reason: `${call.name} was blocked: ${stop.reason}` };
}

/** A question the work can't go on without. */
export function isBlockingQuestion(task: CreatedTask): boolean {
  return task.kind === "question" && task.blocking && task.handoff?.intent === "ask";
}

function isStoppedStep(call: ToolPolicyCall, step: string): boolean {
  return call.name === SUBAGENT_TOOL || isGsdStep(call, step);
}
