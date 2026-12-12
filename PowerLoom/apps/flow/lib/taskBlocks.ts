import { periodStart } from "@powerloom/core";
import { flowDefinitionSchema } from "@powerloom/core/src/models/FlowDefinition";
import type { ExecutionBlock } from "@/models/ExecutionBlock";
import type { RunScope } from "@/models/RunScope";
import type { StepAgents } from "@/models/StepAgents";
import type { TaskBlockRow } from "@/models/TaskBlockRow";
import type { TaskBlocksPage } from "@/models/TaskBlocksPage";
import type { TaskEntryPage } from "@/models/TaskEntryPage";
import type { TaskEntryRef } from "@/models/TaskEntryRef";
import type { TaskPageParams } from "@/models/TaskPageParams";
import type { TaskPill } from "@/models/TaskPill";
import type { ExecutionBadge } from "@/models/ExecutionBadge";
import { findingOnlyBadge } from "./findingOnlyBadge";
import { getDb } from "./db";
import { loadExecutionBadges } from "./executionBadges";
import { unlessFlowTablesMissing } from "./flowTables";
import { loadTaskOutsideFlowRows } from "./outsideTaskRows";
import { taskOutsideFlowOf } from "./outsideTasks";
import { loadTaskEntryPage } from "./taskEntryPage";
import { executionProgress } from "./stepLooks";
import { blockStepsOf } from "./taskBlockSteps";
import { loadTaskBlockRows } from "./taskBlockRows";
import { targetOf } from "./views";

/** One page of the Tasks list: its blocks, in the query's order, and the tasks no flow touched (only without a scope); null when the flow tables are missing. An execution scope has no period (""). */
export async function loadTaskBlocks(scope: RunScope | null, range: string, vault: string, agents: StepAgents, pill: TaskPill, search: string, params: TaskPageParams): Promise<TaskBlocksPage | null> {
  const since = range ? await periodStart(getDb(), range, vault) : null;

  return unlessFlowTablesMissing(async () => {
    const page = await loadTaskEntryPage(scope, since, vault, pill, search, params);
    const [executions, outside] = await Promise.all([loadTaskBlockRows(idsOf(page, "execution"), vault), loadTaskOutsideFlowRows(idsOf(page, "task"), vault)]);
    const badges = await loadExecutionBadges(executions);

    return { blocks: { executions: executions.map((row) => executionBlockOf(row, agents, badges.get(row.id) as ExecutionBadge)), outside: outside.map(taskOutsideFlowOf) }, page };
  });
}

function idsOf(page: TaskEntryPage, kind: TaskEntryRef["kind"]): string[] {
  return page.refs.filter((ref) => ref.kind === kind).map((ref) => ref.id);
}

function executionBlockOf(row: TaskBlockRow, agents: StepAgents, badge: ExecutionBadge): ExecutionBlock {
  const definition = flowDefinitionSchema.parse(row.definition);
  const steps = blockStepsOf(row, definition, agents);

  return {
    id: row.id,
    flowName: row.flowName,
    status: row.status,
    waitsOnYou: row.waitsOnYou,
    badge: findingOnlyBadge(row, row.tasks) ?? badge,
    target: targetOf(row),
    targetTitle: row.targetTitle,
    targetDeleted: row.targetDeleted,
    startedOverAs: row.startedOverAs,
    startedAt: row.startedAt.toISOString(),
    lastChangeAt: new Date(row.lastChangeAt).toISOString(),
    steps,
    progress: executionProgress(steps.flatMap((step) => (step.type === "agent" ? [step] : []))),
  };
}
