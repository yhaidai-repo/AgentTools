import type { ExecutionState } from "@powerloom/core/src/flows";
import { flowDefinitionSchema } from "@powerloom/core/src/models/FlowDefinition";
import type { ExecutionBadge } from "@/models/ExecutionBadge";
import type { ExecutionBlock } from "@/models/ExecutionBlock";
import type { StepAgents } from "@/models/StepAgents";
import type { TaskBlockRow } from "@/models/TaskBlockRow";
import { findingOnlyBadge } from "./findingOnlyBadge";
import { gridActionsOffered } from "./executionRerun";
import { executionProgress } from "./stepLooks";
import { blockStepsOf, waitingStepsOf } from "./taskBlockSteps";
import { targetOf } from "./views";

/** One execution of the Tasks page: its row, its badge, and what core read of its running tasks (`state`; none for an execution that is not running). */
export function executionBlockOf(row: TaskBlockRow, agents: StepAgents, badge: ExecutionBadge, state: ExecutionState | undefined): ExecutionBlock {
  const definition = flowDefinitionSchema.parse(row.definition);
  const waitingFor = waitingStepsOf(state?.attention.waitingFor ?? []);
  const steps = blockStepsOf(row, definition, agents, new Set(waitingFor.map((item) => item.taskId)));

  return {
    id: row.id,
    flowName: row.flowName,
    status: row.status,
    pbiId: row.pbiId,
    waitsOnYou: row.waitsOnYou,
    badge: findingOnlyBadge(row, row.tasks) ?? badge,
    target: targetOf(row),
    targetTitle: row.targetTitle,
    targetDeleted: row.targetDeleted,
    startedOverAs: row.startedOverAs,
    startedAt: row.startedAt.toISOString(),
    lastChangeAt: new Date(row.lastChangeAt).toISOString(),
    waitingFor,
    offersContinue: gridActionsOffered(row, state).rerun,
    steps,
    progress: executionProgress(steps.flatMap((step) => (step.type === "agent" ? [step] : []))),
  };
}
