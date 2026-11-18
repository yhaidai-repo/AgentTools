import { flowOf, readExecutionAttentions, readExecutionBugs, readFlow, readFlowExecution } from "@powerloom/core/src/flows";
import type { ExecutionAttention } from "@powerloom/core/src/models/ExecutionAttention";
import { readFlowExecutionRuns } from "@powerloom/core/src/flowRuns";
import { flow, flowExecution, localItem } from "@powerloom/db";
import { eq, sql } from "drizzle-orm";
import { getDb } from "./db";
import type { ExecutionBadge } from "@/models/ExecutionBadge";
import type { FlowSummary } from "@/models/FlowSummary";
import type { RunningExecution } from "@/models/RunningExecution";
import type { WorkspaceFlow } from "@/models/WorkspaceFlow";
import { badgesOf } from "./executionBadges";
import { executionViewOf, type ExecutionView } from "./views";

// The pages' reads (core's drizzle reads with the app's database), shaped for the browser.

// Drizzle leaves the table off a column in a single-table select, which would read the subquery's own id: the outer column is named.
const FLOW_ID = sql.raw('"flow"."id"');

// Every flow of the vault, oldest first (a flow without a position stacks in this order), each with its position and the
// execution that runs now: one query, the running execution a correlated subquery; then one query for the running
// executions' tasks, for their pills.
export async function listFlows(vault: string): Promise<WorkspaceFlow[]> {
  const rows = await getDb().select({ row: flow, runningExecutionId: runningExecutionIdOfFlow() }).from(flow).where(eq(flow.vault, vault)).orderBy(flow.createdAt, flow.id);

  const attentions = await readExecutionAttentions(getDb(), rows.flatMap((found) => (found.runningExecutionId ? [found.runningExecutionId] : [])));

  return rows.map(({ row, runningExecutionId: running }) => workspaceFlowOf(row, running, runningOf(running, attentions)));
}

// The flows of the vault for the Flows list, oldest first: only the columns a line shows, and the pill of what runs now (the running executions' tasks read in one query).
export async function listFlowSummaries(vault: string): Promise<FlowSummary[]> {
  const rows = await getDb().select({ id: flow.id, name: flow.name, description: flow.description, runningExecutionId: runningExecutionIdOfFlow() }).from(flow).where(eq(flow.vault, vault)).orderBy(flow.createdAt, flow.id);
  const attentions = await readExecutionAttentions(getDb(), rows.flatMap((found) => (found.runningExecutionId ? [found.runningExecutionId] : [])));

  return rows.map((row) => ({ id: row.id, name: row.name, description: row.description ?? "", running: runningOf(row.runningExecutionId, attentions) }));
}

// The flow's newest running execution, a correlated subquery of the flow's row.
function runningExecutionIdOfFlow() {
  return sql<string | null>`(select ${flowExecution.id} from ${flowExecution} where ${flowExecution.flowId} = ${FLOW_ID} and ${flowExecution.status} = 'running' order by ${flowExecution.startedAt} desc, ${flowExecution.id} desc limit 1)`;
}

function runningOf(executionId: string | null, attentions: ReadonlyMap<string, ExecutionAttention>): RunningExecution | null {
  if (executionId === null || !attentions.has(executionId)) {
    return null;
  }

  return { id: executionId, badge: badgesOf([{ id: executionId, status: "running" }], attentions).get(executionId) as ExecutionBadge };
}

export function workspaceFlowOf(row: typeof flow.$inferSelect, runningExecutionId: string | null, running: RunningExecution | null = null): WorkspaceFlow {
  const { id, name, version, definition, updatedAt, trigger, approval } = flowOf(row);

  return { id, name, version, definition, settings: { trigger, approval, triggerFilter: row.triggerFilter ?? null, description: row.description ?? "" }, updatedAt: updatedAt.toISOString(), position: row.position, runningExecutionId, running };
}

export function getFlow(id: string, vault: string) {
  return readFlow(getDb(), id, vault);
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
