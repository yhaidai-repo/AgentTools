import { flow, flowExecution, localItem } from "@powerloom/db";
import { and, desc, eq, inArray, or } from "drizzle-orm";
import type { ExecutionBadge } from "@/models/ExecutionBadge";
import type { PbiExecution } from "@/models/PbiExecution";
import { getDb } from "./db";
import { loadExecutionBadges } from "./executionBadges";
import { unlessFlowTablesMissing } from "./flowTables";

// The latest executions on the page; older ones stay on the Executions page.
const EXECUTION_LIMIT = 20;

// Executions that target the PBI itself (older ones) or one of its tasks, newest first; empty when the flow tables are missing.
export async function loadPbiExecutions(adoId: number, vault: string): Promise<PbiExecution[]> {
  const ofItsTasks = inArray(flowExecution.itemId, getDb().select({ id: localItem.id }).from(localItem).where(eq(localItem.pbiId, adoId)));
  const executions = await unlessFlowTablesMissing(async () => {
    const rows = await getDb()
      .select({ id: flowExecution.id, flowName: flow.name, status: flowExecution.status, startedAt: flowExecution.startedAt })
      .from(flowExecution)
      .innerJoin(flow, eq(flow.id, flowExecution.flowId))
      .where(and(eq(flowExecution.vault, vault), or(eq(flowExecution.pbiId, adoId), ofItsTasks)))
      .orderBy(desc(flowExecution.startedAt), desc(flowExecution.id))
      .limit(EXECUTION_LIMIT);

    const badges = await loadExecutionBadges(rows);

    return rows.map((row) => ({ id: row.id, flowName: row.flowName, badge: badges.get(row.id) as ExecutionBadge, startedAt: row.startedAt.toISOString() }));
  });

  return executions ?? [];
}
