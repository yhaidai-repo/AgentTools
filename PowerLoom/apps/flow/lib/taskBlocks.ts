import { periodStart } from "@powerloom/core";
import { flowDefinitionSchema } from "@powerloom/core/src/models/FlowDefinition";
import type { ExecutionBlock } from "@/models/ExecutionBlock";
import type { RunScope } from "@/models/RunScope";
import type { StepAgents } from "@/models/StepAgents";
import type { TaskBlockRow } from "@/models/TaskBlockRow";
import type { TaskBlocks } from "@/models/TaskBlocks";
import type { TaskOutsideFlow } from "@/models/TaskOutsideFlow";
import { getDb } from "./db";
import { unlessFlowTablesMissing } from "./flowTables";
import { loadTaskOutsideFlowRows } from "./outsideTaskRows";
import { taskOutsideFlowOf } from "./outsideTasks";
import { executionProgress } from "./stepLooks";
import { blockStepsOf } from "./taskBlockSteps";
import { loadTaskBlockRows } from "./taskBlockRows";
import { targetOf } from "./views";

/** The Tasks page's blocks, in the query's order, and the tasks no flow touched (only without a scope); null when the flow tables are missing. An execution scope has no period (""). */
export async function loadTaskBlocks(scope: RunScope | null, range: string, vault: string, agents: StepAgents): Promise<TaskBlocks | null> {
  const since = range ? await periodStart(getDb(), range, vault) : null;
  const loaded = await unlessFlowTablesMissing(() => Promise.all([loadTaskBlockRows(scope, since, vault), loadOutside(scope, since, vault)]));

  return loaded && { executions: loaded[0].map((row) => executionBlockOf(row, agents)), outside: loaded[1] };
}

async function loadOutside(scope: RunScope | null, since: Date | null, vault: string): Promise<TaskOutsideFlow[]> {
  return scope ? [] : (await loadTaskOutsideFlowRows(since, vault)).map(taskOutsideFlowOf);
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
    lastChangeAt: new Date(row.lastChangeAt).toISOString(),
    steps,
    progress: executionProgress(steps.flatMap((step) => (step.type === "agent" ? [step] : []))),
  };
}
