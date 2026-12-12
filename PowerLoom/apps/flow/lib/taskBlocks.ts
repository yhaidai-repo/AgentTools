import { periodStart } from "@powerloom/core";
import { readExecutionStates } from "@powerloom/core/src/flows";
import type { RunScope } from "@/models/RunScope";
import type { StepAgents } from "@/models/StepAgents";
import type { TaskBlocksPage } from "@/models/TaskBlocksPage";
import type { TaskEntryPage } from "@/models/TaskEntryPage";
import type { TaskEntryRef } from "@/models/TaskEntryRef";
import type { TaskPageParams } from "@/models/TaskPageParams";
import type { TaskPill } from "@/models/TaskPill";
import type { ExecutionBadge } from "@/models/ExecutionBadge";
import { getDb } from "./db";
import { badgesOfStates } from "./executionBadges";
import { unlessFlowTablesMissing } from "./flowTables";
import { loadTaskOutsideFlowRows } from "./outsideTaskRows";
import { taskOutsideFlowOf } from "./outsideTasks";
import { loadTaskEntryPage } from "./taskEntryPage";
import { loadTaskBlockRows } from "./taskBlockRows";
import { executionBlockOf } from "./taskBlockState";

/** One page of the Tasks list: its blocks, in the query's order, and the tasks no flow touched (only without a scope); null when the flow tables are missing. An execution scope has no period (""). */
export async function loadTaskBlocks(scope: RunScope | null, range: string, vault: string, agents: StepAgents, pill: TaskPill, search: string, params: TaskPageParams): Promise<TaskBlocksPage | null> {
  const since = range ? await periodStart(getDb(), range, vault) : null;

  return unlessFlowTablesMissing(async () => {
    const page = await loadTaskEntryPage(scope, since, vault, pill, search, params);
    const [executions, outside] = await Promise.all([loadTaskBlockRows(idsOf(page, "execution"), vault), loadTaskOutsideFlowRows(idsOf(page, "task"), vault)]);
    const states = await readExecutionStates(getDb(), executions);
    const badges = badgesOfStates(executions, states);

    return { blocks: { executions: executions.map((row) => executionBlockOf(row, agents, badges.get(row.id) as ExecutionBadge, states.get(row.id))), outside: outside.map(taskOutsideFlowOf) }, page };
  });
}

function idsOf(page: TaskEntryPage, kind: TaskEntryRef["kind"]): string[] {
  return page.refs.filter((ref) => ref.kind === kind).map((ref) => ref.id);
}
