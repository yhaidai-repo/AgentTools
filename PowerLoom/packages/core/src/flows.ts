import { agentRun, bug, flow, flowExecution, flowTriggerEvent, localItem, workItem, type PowerLoomDb } from "@powerloom/db";
import { and, count, desc, eq, getTableColumns, inArray, max, ne, sql, type SQL } from "drizzle-orm";
import { startedByOf, type FlowStartEvent } from "./flowStartedBy";
import { attentionOf } from "./flowAttention";
import { flowLoopRoundsOf } from "./flowLoopRounds";
import type { RunModel } from "./models/RunModel";
import { runModelOf } from "./runModel";
import { flowStepsOf, type FlowTaskRow } from "./flowSteps";
import type { Flow } from "./models/Flow";
import { flowDefinitionSchema, type FlowDefinition } from "./models/FlowDefinition";
import type { FlowExecution } from "./models/FlowExecution";
import type { FlowExecutionBug } from "./models/FlowExecutionBug";
import type { ExecutionAttention } from "./models/ExecutionAttention";

// Flows and their executions are saved through PowerLoom (the Flows feature); the Flow app reads them here, as the web
// reads its pages. A row's definition is parsed with the one schema, so a page never sees a shape the API didn't write.
// An execution's steps come from its tasks (flow_execution_id) and their runs, as the backend's view computes them.

export async function readFlows(db: PowerLoomDb, vault: string): Promise<Flow[]> {
  const rows = await db.select().from(flow).where(eq(flow.vault, vault)).orderBy(desc(flow.updatedAt), flow.id);

  return rows.map(flowOf);
}

export async function readFlow(db: PowerLoomDb, id: string, vault: string): Promise<Flow | null> {
  const [row] = await db.select().from(flow).where(and(eq(flow.id, id), eq(flow.vault, vault)));

  return row ? flowOf(row) : null;
}

/** An execution row, with the execution that started it over (the first, if several did) when the query read it. */
export type ExecutionRow = typeof flowExecution.$inferSelect & { startedOverAs?: string | null };

// The execution row and, as a correlated subquery of the same query, the execution that started it over (the outer id is named in full: a
// single-table select leaves a column reference unqualified, which the subquery would read as its own).
const EXECUTION_COLUMNS = {
  ...getTableColumns(flowExecution),
  startedOverAs: sql<string | null>`(select min(successor.id) from flow_execution successor where successor.started_over_from = flow_execution.id)`,
};

// Newest first; `flowId` narrows to one flow.
export async function readFlowExecutions(db: PowerLoomDb, vault: string, options: { flowId?: string | null; limit?: number } = {}): Promise<FlowExecution[]> {
  const where = options.flowId ? and(eq(flowExecution.vault, vault), eq(flowExecution.flowId, options.flowId)) : eq(flowExecution.vault, vault);
  const rows = await db.select(EXECUTION_COLUMNS).from(flowExecution).where(where).orderBy(desc(flowExecution.startedAt), desc(flowExecution.id)).limit(options.limit ?? 50);
  const tasks = await readExecutionTasks(db, rows.map((row) => row.id));
  const events = await readStartEvents(db, rows);

  return rows.map((row) => executionOf(row, tasks.get(row.id) ?? [], events.get(row.triggerEventId ?? 0) ?? null));
}

export async function readFlowExecution(db: PowerLoomDb, id: string, vault: string): Promise<FlowExecution | null> {
  const [row] = await db.select(EXECUTION_COLUMNS).from(flowExecution).where(and(eq(flowExecution.id, id), eq(flowExecution.vault, vault)));

  if (!row) {
    return null;
  }

  const tasks = await readExecutionTasks(db, [row.id]);
  const events = await readStartEvents(db, [row]);

  return executionOf(row, tasks.get(row.id) ?? [], events.get(row.triggerEventId ?? 0) ?? null);
}

/** What an execution started from: its flow, the flow's version and the definition snapshot. */
export interface ExecutionSnapshot {
  flowId: string;
  flowVersion: number;
  definition: FlowDefinition;
}

// The snapshot an execution started from; null when the execution is gone or its row no longer parses.
export async function readExecutionSnapshot(db: PowerLoomDb, id: string): Promise<ExecutionSnapshot | null> {
  const [row] = await db.select({ flowId: flowExecution.flowId, flowVersion: flowExecution.flowVersion, definition: flowExecution.definition }).from(flowExecution).where(eq(flowExecution.id, id));
  const parsed = row ? flowDefinitionSchema.safeParse(row.definition) : null;

  return row && parsed?.success ? { flowId: row.flowId, flowVersion: row.flowVersion, definition: parsed.data } : null;
}

// The model its person chose for the task an execution runs for (its target): what the node tasks made in the execution inherit. Null
// when the target has none, is no task (a PBI), or holds one that can't be read.
export async function readExecutionTargetModel(db: PowerLoomDb, id: string): Promise<RunModel | null> {
  const [row] = await db.select({ data: localItem.data }).from(flowExecution).innerJoin(localItem, eq(localItem.id, flowExecution.itemId)).where(eq(flowExecution.id, id));

  return runModelOf(row?.data ?? null);
}

export function flowOf(row: typeof flow.$inferSelect): Flow {
  return { id: row.id, vault: row.vault, name: row.name, version: row.version, definition: definitionOf(row.definition), trigger: row.trigger, triggerFilter: row.triggerFilter ?? null, schedule: row.schedule ?? null, approval: row.approval, createdAt: row.createdAt, updatedAt: row.updatedAt };
}

export function executionOf(row: ExecutionRow, tasks: readonly FlowTaskRow[] = [], event: FlowStartEvent | null = null): FlowExecution {
  const definition = definitionOf(row.definition);

  return {
    id: row.id,
    flowId: row.flowId,
    flowVersion: row.flowVersion,
    vault: row.vault,
    targetKind: row.targetKind,
    pbiId: row.pbiId,
    itemId: row.itemId,
    status: row.status,
    error: row.error,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
    startedOverFrom: row.startedOverFrom,
    startedOverAs: row.startedOverAs ?? null,
    warnings: [],
    definition,
    steps: flowStepsOf(row.id, row.status, definition, tasks),
    loops: flowLoopRoundsOf(row.id, definition, tasks),
    startedBy: startedByOf(event),
    attention: attentionOf(tasks),
  };
}

// The bugs found by the tasks of the execution (bug.handled_execution_id), which the execution handled through its calls.
export async function readExecutionBugs(db: PowerLoomDb, executionId: string): Promise<FlowExecutionBug[]> {
  return db.select({ adoId: bug.workItemId, title: workItem.title }).from(bug).innerJoin(workItem, eq(workItem.adoId, bug.workItemId)).where(eq(bug.handledExecutionId, executionId)).orderBy(bug.workItemId);
}

// The events that started the executions, by event id: one query.
async function readStartEvents(db: PowerLoomDb, executions: readonly (typeof flowExecution.$inferSelect)[]): Promise<Map<number, FlowStartEvent>> {
  const ids = executions.map((execution) => execution.triggerEventId).filter((id): id is number => id !== null);

  if (ids.length === 0) {
    return new Map();
  }

  const rows = await db.select({ id: flowTriggerEvent.id, trigger: flowTriggerEvent.trigger, subjectKey: flowTriggerEvent.subjectKey, payload: flowTriggerEvent.payload }).from(flowTriggerEvent).where(inArray(flowTriggerEvent.id, ids));

  return new Map(rows.map((row) => [row.id, { trigger: row.trigger, subjectKey: row.subjectKey, payload: row.payload }]));
}

// The attention of each execution, by id, from its tasks in one query: the Flows canvas shows it on a pipeline's running
// execution.
export async function readExecutionAttentions(db: PowerLoomDb, executionIds: string[]): Promise<Map<string, ExecutionAttention>> {
  const tasks = await readExecutionTasks(db, executionIds);

  return new Map(executionIds.map((id) => [id, attentionOf(tasks.get(id) ?? [])]));
}

// The items that are an execution's tasks: those carrying its id but its findings (a finding belongs to the execution without
// holding it open or waiting on a person there, as the backend's FlowExecutionTasks reads them).
export function executionTaskConditions(executionIds: string[]): SQL {
  return and(inArray(localItem.flowExecutionId, executionIds), ne(localItem.kind, "finding"))!;
}

// Every task of the executions, a deleted one too (it still stands for its node, and the execution fails on it), with its
// run count and latest run, by execution, oldest first.
async function readExecutionTasks(db: PowerLoomDb, executionIds: string[]): Promise<Map<string, FlowTaskRow[]>> {
  const byExecution = new Map<string, FlowTaskRow[]>();

  if (executionIds.length === 0) {
    return byExecution;
  }

  const executionId = sql<string>`${localItem.flowExecutionId}`;
  const rows = await db
    .select({ id: localItem.id, kind: localItem.kind, status: localItem.status, assignee: localItem.assignee, parentId: localItem.parentId, data: localItem.data, attempts: localItem.attempts, heldBy: localItem.heldBy, executionId, runs: count(agentRun.id), lastRunId: max(agentRun.id), activeRuns: sql<number>`count(*) filter (where ${agentRun.outcome} = 'running' and ${agentRun.endedAt} is null and ${agentRun.startedAt} > now() - interval '6 hours')` })
    .from(localItem)
    .leftJoin(agentRun, eq(agentRun.itemId, localItem.id))
    .where(executionTaskConditions(executionIds))
    .groupBy(localItem.id)
    .orderBy(localItem.createdAt, localItem.id);

  const open = await openItemIds(db, rows.flatMap((row) => dependenciesOf(row.data)));
  const openPeople = await openItemIds(db, rows.flatMap(personItemIdsOf), HUMAN);

  for (const row of rows) {
    const tasks = byExecution.get(row.executionId) ?? [];
    const openDependencies = dependenciesOf(row.data).filter((id) => open.has(id) && id !== row.id);

    tasks.push({ id: row.id, kind: row.kind, status: row.status, assignee: row.assignee, parentId: row.parentId, data: row.data, runs: Number(row.runs), lastRunId: row.lastRunId === null ? null : Number(row.lastRunId), hasFailed: row.status === "open" && (row.attempts > 0 || row.heldBy.length > 0), heldBy: row.heldBy, runActive: Number(row.activeRuns) > 0, openDependencies, waitsOnPeople: personItemIdsOf(row).filter((id) => openPeople.has(id)) });
    byExecution.set(row.executionId, tasks);
  }

  return byExecution;
}

// A human task is assigned to "human" (core's isHumanWork).
const HUMAN = "human";
const WAITS_ON_PREFIX = "Waiting for ";
const WAITS_ON_TASKS = /^Waiting for [A-Z]+-\d/;

// The items a task may wait on a person for: its plain "Waiting for …" hold names them, and a blocked task keeps what it waits for in
// its dependsOn (a stop's questions); Continue leaves such a step to those items.
function personItemIdsOf(row: { status: string; heldBy: readonly string[]; data: unknown }): string[] {
  const held = waitedOnIdsOf(row.heldBy);

  return row.status === "blocked" ? [...new Set([...held, ...dependenciesOf(row.data)])] : held;
}

function dependenciesOf(data: unknown): string[] {
  const dependsOn = (data as { dependsOn?: unknown } | null)?.dependsOn;

  return Array.isArray(dependsOn) ? dependsOn.filter((id): id is string => typeof id === "string") : [];
}

// The ids a dispatcher's plain "Waiting for XT-1, Q-1" hold names (not its "Waiting for you: …" or "Waiting for access: …" ones).
function waitedOnIdsOf(heldBy: readonly string[]): string[] {
  const reason = heldBy.find((held) => WAITS_ON_TASKS.test(held));

  return reason ? idsOfList(reason.slice(WAITS_ON_PREFIX.length)) : [];
}

function idsOfList(list: string): string[] {
  return list.split(",").map((id) => id.trim()).filter(Boolean);
}

// Which of the items are unsettled (the statuses that hold a task behind them, as the backend's TaskDependencies counts them),
// only those assigned to the assignee when given.
async function openItemIds(db: PowerLoomDb, ids: string[], assignee?: string): Promise<Set<string>> {
  if (ids.length === 0) {
    return new Set();
  }

  const unsettled = and(inArray(localItem.id, [...new Set(ids)]), inArray(localItem.status, ["open", "in-progress", "blocked", "draft"]));
  const rows = await db.select({ id: localItem.id }).from(localItem).where(assignee === undefined ? unsettled : and(unsettled, eq(localItem.assignee, assignee)));

  return new Set(rows.map((row) => row.id));
}

function definitionOf(json: unknown): FlowDefinition {
  return flowDefinitionSchema.parse(json);
}
