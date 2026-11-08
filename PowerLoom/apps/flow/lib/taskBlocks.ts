import { periodStart } from "@powerloom/core";
import { flowDefinitionSchema } from "@powerloom/core/src/models/FlowDefinition";
import type { ExecutionBlock } from "@/models/ExecutionBlock";
import type { RunScope } from "@/models/RunScope";
import type { StepAgents } from "@/models/StepAgents";
import type { TaskBlockRow } from "@/models/TaskBlockRow";
import { getDb } from "./db";
import { unlessFlowTablesMissing } from "./flowTables";
import { executionProgress } from "./stepLooks";
import { blockStepsOf } from "./taskBlockSteps";
import { loadTaskBlockRows } from "./taskBlockRows";
import { targetOf } from "./views";

/** The Tasks page's blocks, in the query's order; null when the flow tables are missing. An execution scope has no period (""). */
export async function loadTaskBlocks(scope: RunScope | null, range: string, vault: string, agents: StepAgents): Promise<ExecutionBlock[] | null> {
  const since = range ? await periodStart(getDb(), range, vault) : null;
  const rows = await unlessFlowTablesMissing(() => loadTaskBlockRows(scope, since, vault));

  return rows?.map((row) => executionBlockOf(row, agents)) ?? null;
}

function executionBlockOf(row: TaskBlockRow, agents: StepAgents): ExecutionBlock {
  const definition = flowDefinitionSchema.parse(row.definition);
  const steps = blockStepsOf(row, definition, agents);

  return {
    id: row.id,
    flowName: row.flowName,
    status: row.status,
    waitsOnYou: row.waitsOnYou,
    target: targetOf(row),
    targetTitle: row.targetTitle,
    startedAt: row.startedAt.toISOString(),
    steps,
    progress: executionProgress(steps.flatMap((step) => (step.type === "agent" ? [step] : []))),
  };
}
