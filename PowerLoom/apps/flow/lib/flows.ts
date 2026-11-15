import { flowOf, readExecutionAttentions, readExecutionBugs, readFlow, readFlowExecution } from "@powerloom/core/src/flows";
import type { ExecutionAttention } from "@powerloom/core/src/models/ExecutionAttention";
import { readFlowExecutionRuns } from "@powerloom/core/src/flowRuns";
import { flow, flowExecution, localItem } from "@powerloom/db";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb } from "./db";
import type { ExecutionEntry } from "@/models/ExecutionEntry";
import type { FlowExecutionList } from "@/models/FlowExecutionList";
import type { RunningExecution } from "@/models/RunningExecution";
import type { WorkspaceFlow } from "@/models/WorkspaceFlow";
import { executionListsOf, latestExecutionId } from "./executionLists";
import { executionStatusBadge } from "./executionStatus";
import { executionViewOf, type ExecutionView } from "./views";

// The pages' reads (core's drizzle reads with the app's database), shaped for the browser.

// Drizzle leaves the table off a column in a single-table select, which would read the subquery's own id: the outer column is named.
const FLOW_ID = sql.raw('"flow"."id"');

// Every flow of the vault, oldest first (a flow without a position stacks in this order), each with its position and the
// execution that runs now: one query, the running execution a correlated subquery; then one query for the running
// executions' tasks, for their pills.
export async function listFlows(vault: string): Promise<WorkspaceFlow[]> {
  const runningExecutionId = sql<string | null>`(select ${flowExecution.id} from ${flowExecution} where ${flowExecution.flowId} = ${FLOW_ID} and ${flowExecution.status} = 'running' order by ${flowExecution.startedAt} desc, ${flowExecution.id} desc limit 1)`;
  const rows = await getDb().select({ row: flow, runningExecutionId }).from(flow).where(eq(flow.vault, vault)).orderBy(flow.createdAt, flow.id);

  const attentions = await readExecutionAttentions(getDb(), rows.flatMap((found) => (found.runningExecutionId ? [found.runningExecutionId] : [])));

  return rows.map(({ row, runningExecutionId: running }) => workspaceFlowOf(row, running, runningOf(running, attentions)));
}

function runningOf(executionId: string | null, attentions: ReadonlyMap<string, ExecutionAttention>): RunningExecution | null {
  const attention = executionId === null ? undefined : attentions.get(executionId);

  return executionId !== null && attention ? { id: executionId, badge: executionStatusBadge({ status: "running", attention }) } : null;
}

export function workspaceFlowOf(row: typeof flow.$inferSelect, runningExecutionId: string | null, running: RunningExecution | null = null): WorkspaceFlow {
  const { id, name, version, definition, updatedAt, trigger, approval } = flowOf(row);

  return { id, name, version, definition, settings: { trigger, approval, triggerFilter: row.triggerFilter ?? null }, updatedAt: updatedAt.toISOString(), position: row.position, runningExecutionId, running };
}

export function getFlow(id: string, vault: string) {
  return readFlow(getDb(), id, vault);
}

// The Executions page: every flow of the vault that has run, the one whose latest execution started last first, each
// with its executions' ids, statuses and start times, newest first. One query, grouped by flow.
export async function listFlowExecutions(vault: string): Promise<FlowExecutionList[]> {
  const executions = sql<ExecutionEntry[]>`json_agg(json_build_object('id', ${flowExecution.id}, 'status', ${flowExecution.status}, 'startedAt', ${flowExecution.startedAt}) order by ${flowExecution.startedAt} desc, ${flowExecution.id} desc)`;
  const latestStart = sql`max(${flowExecution.startedAt})`;
  const rows = await getDb()
    .select({ flowId: flow.id, flowName: flow.name, executions })
    .from(flow)
    .innerJoin(flowExecution, eq(flowExecution.flowId, flow.id))
    .where(and(eq(flow.vault, vault), eq(flowExecution.vault, vault)))
    .groupBy(flow.id, flow.name)
    .orderBy(desc(latestStart), flow.id);

  return executionListsOf(rows);
}

// The execution each frame opens on, in full: one view per flow on the canvas, never the older ones (the pager fetches those).
export async function latestExecutionViews(lists: readonly FlowExecutionList[], vault: string): Promise<ExecutionView[]> {
  const views = await Promise.all(lists.map((list) => getExecution(latestExecutionId(list), vault)));

  return views.filter((view): view is ExecutionView => view !== null);
}

export async function getExecution(id: string, vault: string): Promise<ExecutionView | null> {
  const db = getDb();
  const execution = await readFlowExecution(db, id, vault);

  if (!execution) return null;

  const [flow, runs, bugs] = await Promise.all([readFlow(db, execution.flowId, vault), readFlowExecutionRuns(db, id), readExecutionBugs(db, id)]);

  const waitingTitle = await titleOfItem(db, execution.attention.waitingForItemId);

  return { ...executionViewOf(execution, flow?.name ?? execution.flowId, runs, bugs), waitingTitle };
}

// The title of the item an execution waits for, for its card to name; null for none or one that is gone.
async function titleOfItem(db: ReturnType<typeof getDb>, id: string | null): Promise<string | null> {
  if (id === null) {
    return null;
  }

  const [item] = await db.select({ title: localItem.title }).from(localItem).where(eq(localItem.id, id));

  return item?.title ?? null;
}
