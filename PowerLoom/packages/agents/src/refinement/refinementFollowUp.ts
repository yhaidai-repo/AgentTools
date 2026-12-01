import { ANY_AGENT, type ApprovalMode, type NewHandoff } from "@powerloom/core";
import { handoffRowOf } from "../taskCreation/commitCreatedTasks";
import { inheritedApproval } from "../taskCreation/inheritedApproval";
import { runModelData } from "../taskCreation/runModelData";
import { inheritedFlowMarkers } from "../taskCreation/taskFlowData";
import type { RefinementFollowUp } from "./models/RefinementFollowUp";

const TITLE = "Refine the PBI again with the answers";

// A refinement run that hands questions or tasks to the user is followed by a refinement task that waits for them
// (dependsOn; it also waits for the run's research tasks) and starts once they are closed: it reads the answers, updates
// the refinement and hands on to planning (user decision 2026-10-15). Not when the run queued planning itself.
//
// Better Refinement's follow-up as a hand-off (user decision 2026-10-28): the refinement task that carries the run's
// work on, the new follow-up or the one already open on the PBI (PowerLoom finds it when it writes), gets a continue hand-off from
// the run's task, so the settlement ends that task done. The item is null when no follow-up is needed.
//
// A new follow-up stays under the run's task and in its flow execution and node (bug 9000019): its own hand-off to planning then joins
// the node's planning task instead of making a second one outside the flow.
export function followUpItem(followUp: RefinementFollowUp & { taskId: string }, agent: string, approval?: ApprovalMode): object | null {
  const dependsOn = followUpDependsOn(followUp);

  if (dependsOn.length === 0) {
    return null;
  }

  return {
    prefix: "RT", pbiId: followUp.pbiId, kind: "refinement", vault: null, parentId: followUp.taskId, flowExecutionId: followUpExecutionId(followUp), title: TITLE, status: "open", assignee: ANY_AGENT, body: `Starts once ${dependsOn.join(", ")} are closed: rerun refinement with their answers.`,
    data: { dependsOn, ...runModelData(followUp, { runModel: null }), ...inheritedApproval({ approval }), ...inheritedFlowMarkers(followUp.flow) }, output: true, createdByRun: true, attach: { kind: "refinement", excludeTaskId: followUp.taskId }, handoff: handoffRowOf(followUpHandoff(followUp, agent, dependsOn)),
  };
}

export function followUpExecutionId(followUp: RefinementFollowUp): string | null {
  return followUp.flow?.flowExecutionId ?? null;
}

// The version is the one PowerLoom numbers the refinement with: it puts it where `@item.refinementVersion` stands.
function followUpHandoff(followUp: RefinementFollowUp & { taskId: string }, agent: string, dependsOn: string[]): NewHandoff {
  const body = `Refinement v@item.refinementVersion handed questions and tasks on. Once they are closed, refine the PBI again with their answers and hand on to planning.`;

  return { from: { taskId: followUp.taskId, agent, runId: followUp.runId }, toKind: "agent", intent: "continue", gate: "none", package: { body, refs: { results: [`RUN-${followUp.runId}`], items: dependsOn, notes: [] } } };
}

// The items the follow-up waits for; none when no follow-up is needed.
export function followUpDependsOn(followUp: RefinementFollowUp): string[] {
  const isNeeded = followUp.userItemIds.length > 0 && !followUp.planningQueued;

  return isNeeded ? [...followUp.userItemIds, ...followUp.agentItemIds] : [];
}
