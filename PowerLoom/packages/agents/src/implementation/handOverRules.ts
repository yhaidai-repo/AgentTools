import { assignableTypes, flowMarkersOf, runConfigOf, type RunConfig } from "@powerloom/core";
import type { localItem } from "@powerloom/db";
import type { HandOver } from "./models/HandOver";
import type { HandOverFacts } from "./models/HandOverFacts";
import { PLANNING_TASK_TYPE } from "./planningTaskType";
import { REVIEW_TASK_TYPE } from "./reviewStep";

type ItemRow = typeof localItem.$inferSelect;

// The approval setting decides the hand-over (user decision 2026-11-29, WWW-057). Ask: a person takes the branch. Auto in a
// flow: the flow's required next steps take it, else review when the run may create one, and no person is needed; with
// neither, only a person can. Auto outside a flow: review when an agent can do it, and a person still pushes afterwards,
// since nothing else would. What a run config requires is handed on in both modes; planning is a hand-back, never a next step.
export function handOverOf(task: Pick<ItemRow, "data" | "pbiId" | "flowExecutionId">, facts: HandOverFacts): HandOver {
  const config = runConfigOf(task.data);
  const inFlow = flowMarkersOf(task) !== null;
  const isAsk = config.approval === "ask";
  const required = config.mustHandOff.filter((kind) => kind !== PLANNING_TASK_TYPE);
  const isReviewable = task.pbiId !== null && (inFlow || facts.hasBranchReviewer);
  const nextSteps = required.length > 0 || isAsk ? required : optionalReview(config, facts, isReviewable);
  const reviews = nextSteps.includes(REVIEW_TASK_TYPE);
  const waitsForReview = !isAsk && !inFlow && reviews && facts.hasBranchReviewer;

  return {
    toPerson: isAsk || !inFlow || nextSteps.length === 0,
    nextSteps,
    personWaitsFor: waitsForReview ? REVIEW_TASK_TYPE : null,
    refusedSteps: inFlow || reviews ? [] : [REVIEW_TASK_TYPE],
    handedOn: facts.handedOn,
  };
}

function optionalReview(config: RunConfig, facts: HandOverFacts, isReviewable: boolean): string[] {
  const mayCreate = assignableTypes(config, facts.canAssign).includes(REVIEW_TASK_TYPE);

  return isReviewable && mayCreate ? [REVIEW_TASK_TYPE] : [];
}
