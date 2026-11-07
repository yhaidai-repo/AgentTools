import { flowOf, readFlow, readFlowExecution, readFlowExecutions, readFlows } from "@powerloom/core/src/flows";
import { readFlowExecutionRuns } from "@powerloom/core/src/flowRuns";
import { flow, flowExecution } from "@powerloom/db";
import { eq, sql } from "drizzle-orm";
import { getDb } from "./db";
import type { WorkspaceFlow } from "@/models/WorkspaceFlow";
import { executionViewOf, type ExecutionView } from "./views";

// The pages' reads (core's drizzle reads with the app's database), shaped for the browser.

// Drizzle leaves the table off a column in a single-table select, which would read the subquery's own id: the outer column is named.
const FLOW_ID = sql.raw('"flow"."id"');

// Every flow of the vault, oldest first (a flow without a position stacks in this order), each with its position and the
// execution that runs now: one query, the running execution a correlated subquery.
export async function listFlows(vault: string): Promise<WorkspaceFlow[]> {
  const runningExecutionId = sql<string | null>`(select ${flowExecution.id} from ${flowExecution} where ${flowExecution.flowId} = ${FLOW_ID} and ${flowExecution.status} = 'running' order by ${flowExecution.startedAt} desc, ${flowExecution.id} desc limit 1)`;
  const rows = await getDb().select({ row: flow, runningExecutionId }).from(flow).where(eq(flow.vault, vault)).orderBy(flow.createdAt, flow.id);

  return rows.map(({ row, runningExecutionId: running }) => workspaceFlowOf(row, running));
}

export function workspaceFlowOf(row: typeof flow.$inferSelect, runningExecutionId: string | null): WorkspaceFlow {
  const { id, name, version, definition, updatedAt } = flowOf(row);

  return { id, name, version, definition, updatedAt: updatedAt.toISOString(), position: row.position, runningExecutionId };
}

export function getFlow(id: string, vault: string) {
  return readFlow(getDb(), id, vault);
}

export async function listExecutions(vault: string, flowId: string | null): Promise<ExecutionView[]> {
  const db = getDb();
  const [executions, flows] = await Promise.all([readFlowExecutions(db, vault, { flowId, limit: 200 }), readFlows(db, vault)]);
  const names = new Map(flows.map((flow) => [flow.id, flow.name]));

  return executions.map((execution) => executionViewOf(execution, names.get(execution.flowId) ?? execution.flowId));
}

export async function getExecution(id: string, vault: string): Promise<ExecutionView | null> {
  const db = getDb();
  const execution = await readFlowExecution(db, id, vault);

  if (!execution) return null;

  const [flow, runs] = await Promise.all([readFlow(db, execution.flowId, vault), readFlowExecutionRuns(db, id)]);

  return executionViewOf(execution, flow?.name ?? execution.flowId, runs);
}
