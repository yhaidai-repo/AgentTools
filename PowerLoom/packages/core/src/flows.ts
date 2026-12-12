import { agentRun, bug, flow, flowExecution, flowTriggerEvent, localItem, workItem, type FlowExecutionStatus, type PowerLoomDb } from "@powerloom/db";
import { and, count, desc, eq, getTableColumns, inArray, max, ne, sql, type SQL } from "drizzle-orm";
import { startedByOf, type FlowStartEvent } from "./flowStartedBy";
import { factProposalSql } from "./facts/factProposalSql";
import { coordinatorHandOffSql } from "./flowHandOffSql";
import { attentionOf, holdsPersonItemsAsFollowUp, openFactProposalsOf } from "./flowAttention";
import { flowLoopRoundsOf } from "./flowLoopRounds";
import type { RunModel } from "./models/RunModel";
import { runModelOf } from "./runModel";
import { withPersonItemsShown } from "./flowPersonMarkers";
import { flowStepsOf, type FlowTaskRow } from "./flowSteps";
import { executionPbiId, executionStartedOverAs, executionTargetTask, joinsTargetPbi, joinsTargetTask } from "./flowExecutionTarget";
import type { Flow } from "./models/Flow";
import { flowDefinitionSchema, type FlowDefinition } from "./models/FlowDefinition";
import type { FlowExecution } from "./models/FlowExecution";
import type { FlowExecutionBug } from "./models/FlowExecutionBug";
import type { ExecutionSnapshot } from "./models/ExecutionSnapshot";
import type { FlowExecutionStep } from "./models/FlowExecutionStep";
import type { ExecutionAttention } from "./models/ExecutionAttention";
import type { PersonItem } from "./models/PersonItem";
import type { RetiredFollowUp } from "./models/RetiredFollowUp";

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

/** An execution row, with the execution that started it over (the first, if several did) and the titles of its PBI and target task when the query read them. */
export type ExecutionRow = typeof flowExecution.$inferSelect & { startedOverAs?: string | null; pbiTitle?: string | null; targetTitle?: string | null };

// The execution row with the PBI it runs for (executionPbiId) and, from the same query, that PBI's and the target task's titles and, as a
// correlated subquery, the execution that started it over.
const EXECUTION_COLUMNS = {
  ...getTableColumns(flowExecution),
  pbiId: executionPbiId(),
  pbiTitle: workItem.title,
  targetTitle: executionTargetTask.title,
  startedOverAs: executionStartedOverAs(),
};

function selectExecutions(db: PowerLoomDb) {
  return db.select(EXECUTION_COLUMNS).from(flowExecution).leftJoin(executionTargetTask, joinsTargetTask()).leftJoin(workItem, joinsTargetPbi());
}

// Newest first; `flowId` narrows to one flow.
export async function readFlowExecutions(db: PowerLoomDb, vault: string, options: { flowId?: string | null; limit?: number } = {}): Promise<FlowExecution[]> {
  const where = options.flowId ? and(eq(flowExecution.vault, vault), eq(flowExecution.flowId, options.flowId)) : eq(flowExecution.vault, vault);
  const rows = await selectExecutions(db).where(where).orderBy(desc(flowExecution.startedAt), desc(flowExecution.id)).limit(options.limit ?? 50);
  const tasks = await readExecutionTasks(db, rows.map((row) => row.id));
  const events = await readStartEvents(db, rows);

  return rows.map((row) => executionOf(row, tasks.get(row.id) ?? [], events.get(row.triggerEventId ?? 0) ?? null));
}

export async function readFlowExecution(db: PowerLoomDb, id: string, vault: string): Promise<FlowExecution | null> {
  const [row] = await selectExecutions(db).where(and(eq(flowExecution.id, id), eq(flowExecution.vault, vault)));

  if (!row) {
    return null;
  }

  const tasks = await readExecutionTasks(db, [row.id]);
  const events = await readStartEvents(db, [row]);

  return { ...executionOf(row, tasks.get(row.id) ?? [], events.get(row.triggerEventId ?? 0) ?? null), retiredFollowUps: await readRetiredFollowUps(db, row.id) };
}

// The tasks the execution cancelled as its steps' work done twice (the engine writes `retiredBy` when it cancels one); a person's delete takes one off the list.
async function readRetiredFollowUps(db: PowerLoomDb, executionId: string): Promise<RetiredFollowUp[]> {
  return db.select({ id: localItem.id, title: localItem.title }).from(localItem).where(and(sql`${localItem.data}->>'retiredBy' = ${executionId}`, ne(localItem.status, "deleted"))).orderBy(localItem.id);
}

// The snapshot an execution started from, with the flow's name from the same query; null when the execution is gone or its row no longer parses.
export async function readExecutionSnapshot(db: PowerLoomDb, id: string): Promise<ExecutionSnapshot | null> {
  const [row] = await db.select({ flowId: flowExecution.flowId, flowVersion: flowExecution.flowVersion, definition: flowExecution.definition, flowName: sql<string>`(select name from flow where flow.id = ${flowExecution.flowId})`, itemId: flowExecution.itemId, pbiId: flowExecution.pbiId }).from(flowExecution).where(eq(flowExecution.id, id));
  const parsed = row ? flowDefinitionSchema.safeParse(row.definition) : null;

  return row && parsed?.success ? { flowId: row.flowId, flowVersion: row.flowVersion, definition: parsed.data, flowName: row.flowName, itemId: row.itemId, pbiId: row.pbiId } : null;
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
  const { steps, attention } = stateOf(row.id, row.status, definition, tasks);

  return {
    id: row.id,
    flowId: row.flowId,
    flowVersion: row.flowVersion,
    vault: row.vault,
    targetKind: row.targetKind,
    pbiId: row.pbiId,
    pbiTitle: row.pbiTitle ?? null,
    itemId: row.itemId,
    targetTitle: row.targetTitle ?? null,
    status: row.status,
    error: row.error,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
    startedOverFrom: row.startedOverFrom,
    startedOverAs: row.startedOverAs ?? null,
    warnings: [],
    definition,
    steps,
    loops: flowLoopRoundsOf(row.id, definition, tasks),
    startedBy: startedByOf(event),
    attention,
    factsToConfirm: openFactProposalsOf(tasks),
    retiredFollowUps: [],
  };
}

/** What a running execution's tasks say about it, in one pass: its steps (each with the person items drawn on it) and its attention. */
export interface ExecutionState {
  steps: FlowExecutionStep[];
  attention: ExecutionAttention;
}

function stateOf(id: string, status: FlowExecutionStatus, definition: FlowDefinition, tasks: readonly FlowTaskRow[]): ExecutionState {
  const attention = attentionOf(tasks, holdsPersonItemsAsFollowUp(definition));
  const steps = withPersonItemsShown(id, flowStepsOf(id, status, definition, tasks), tasks, attention.waitingFor ?? []);

  return { steps, attention };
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

// The state of each running execution, by id, from the tasks of all of them in one query (the Tasks grid reads the executions it shows,
// with their definitions, so no second query reads those). An execution that isn't running has no entry: its status says everything.
export async function readExecutionStates(db: PowerLoomDb, executions: readonly { id: string; status: FlowExecutionStatus; definition: unknown }[]): Promise<Map<string, ExecutionState>> {
  const running = executions.filter((execution) => execution.status === "running");
  const tasks = await readExecutionTasks(db, running.map((execution) => execution.id));

  return new Map(running.map((execution) => [execution.id, stateOf(execution.id, execution.status, definitionOf(execution.definition), tasks.get(execution.id) ?? [])]));
}

// The attention of each execution, by id (the ids are running executions): the Flows canvas shows it on a pipeline's running
// execution.
export async function readExecutionAttentions(db: PowerLoomDb, executionIds: string[]): Promise<Map<string, ExecutionAttention>> {
  const states = await readExecutionStates(db, await readRunningDefinitions(db, executionIds));

  return new Map(executionIds.map((id) => [id, states.get(id)?.attention ?? attentionOf([])]));
}

async function readRunningDefinitions(db: PowerLoomDb, executionIds: string[]): Promise<{ id: string; status: FlowExecutionStatus; definition: unknown }[]> {
  if (executionIds.length === 0) {
    return [];
  }

  const rows = await db.select({ id: flowExecution.id, definition: flowExecution.definition }).from(flowExecution).where(inArray(flowExecution.id, executionIds));

  return rows.map((row) => ({ ...row, status: "running" }));
}

// The items that are an execution's tasks: those carrying its id but its findings (a finding belongs to the execution without
// holding it open or waiting on a person there, as the backend's FlowExecutionTasks reads them).
export function executionTaskConditions(executionIds: string[]): SQL {
  return and(inArray(localItem.flowExecutionId, executionIds), ne(localItem.kind, "finding"))!;
}

// Every task of the executions, a deleted one too (it still stands for its node, and the execution fails on it), with its
// run count and latest run, by execution, oldest first. A claimed task's run starts after the runner's slot check and the saga's
// busy retries (a run began 59 s after its claim): for 5 minutes after the claim (updated_at) a task with no run is starting, past that it is stalled (KI-013).
async function readExecutionTasks(db: PowerLoomDb, executionIds: string[]): Promise<Map<string, FlowTaskRow[]>> {
  const byExecution = new Map<string, FlowTaskRow[]>();

  if (executionIds.length === 0) {
    return byExecution;
  }

  const executionId = sql<string>`${localItem.flowExecutionId}`;
  const rows = await db
    .select({ id: localItem.id, kind: localItem.kind, title: localItem.title, pbiId: localItem.pbiId, updatedAt: localItem.updatedAt, isFactProposal: factProposalSql("local_item").mapWith(Boolean), isCoordinatorHandOff: coordinatorHandOffSql("local_item").mapWith(Boolean), status: localItem.status, assignee: localItem.assignee, parentId: localItem.parentId, data: localItem.data, attempts: localItem.attempts, heldBy: localItem.heldBy, executionId, runs: count(agentRun.id), lastRunId: max(agentRun.id), activeRuns: sql<number>`count(*) filter (where ${agentRun.outcome} = 'running' and ${agentRun.endedAt} is null and ${agentRun.startedAt} > now() - interval '6 hours')`, isStarting: sql<boolean>`(${localItem.status} = 'in-progress' and ${localItem.updatedAt} > now() - interval '5 minutes')`, waitsOnPeople: personItemsWaitedOn() })
    .from(localItem)
    .leftJoin(agentRun, eq(agentRun.itemId, localItem.id))
    .where(executionTaskConditions(executionIds))
    .groupBy(localItem.id)
    .orderBy(localItem.createdAt, localItem.id);

  const open = await openItemIds(db, rows.flatMap((row) => dependenciesOf(row.data)));

  for (const row of rows) {
    const tasks = byExecution.get(row.executionId) ?? [];
    const openDependencies = dependenciesOf(row.data).filter((id) => open.has(id) && id !== row.id);

    tasks.push({ id: row.id, kind: row.kind, status: row.status, assignee: row.assignee, parentId: row.parentId, data: row.data, runs: Number(row.runs), lastRunId: row.lastRunId === null ? null : Number(row.lastRunId), hasFailed: row.status === "open" && (row.attempts > 0 || row.heldBy.length > 0), heldBy: row.heldBy, runActive: Number(row.activeRuns) > 0, isStarting: row.isStarting, openDependencies, waitsOnPeople: row.waitsOnPeople, ...personOf(row) });
    byExecution.set(row.executionId, tasks);
  }

  return byExecution;
}

// A person's own row (assignee "human") is what a list row needs of it, for the items an execution still needs closed once no agent task is open.
function personOf(row: { id: string; kind: string; status: string; assignee: string; title: string; pbiId: number | null; parentId: string | null; executionId: string; updatedAt: Date; isFactProposal: boolean; isCoordinatorHandOff: boolean }): { person?: PersonItem } {
  if (row.assignee !== "human") {
    return {};
  }

  return { person: { id: row.id, kind: row.kind, status: row.status, title: row.title, pbiId: row.pbiId, flowExecutionId: row.executionId, parentId: row.parentId, updatedAt: row.updatedAt.toISOString(), ...(row.isFactProposal ? { isFactProposal: true } : {}), ...(row.isCoordinatorHandOff ? { isCoordinatorHandOff: true } : {}) } };
}

// The unsettled questions and human tasks (assignee "human") a task waits for, oldest id first, as a correlated subquery of the task's
// row: those its dependsOn and its plain "Waiting for XT-1, Q-1" hold name while it is open or blocked (a stop keeps its questions in
// dependsOn), and those of the dispatcher's "Waiting for you: Q-1, HT-2" hold while it is open (a blocked task's is left from before it
// stopped). A hold is the dispatcher's last check, so an item a person has closed since is left out. A fact proposal is never waited
// for: it holds nothing (core's isFactProposal). A hand-off the Coordinator decides is listed, flagged, as the task does wait for it, but not for the
// person (core's isCoordinatorHandOff). Its updatedAt is spelled as Date.toISOString spells it, as personOf's is.
function personItemsWaitedOn() {
  const named = personItemIdsNamedBy(sql`${localItem.data}`, sql`${localItem.heldBy}`, sql`${localItem.status}`);

  return sql<PersonItem[]>`(select coalesce(jsonb_agg(jsonb_build_object('id', person.id, 'kind', person.kind, 'status', person.status, 'title', person.title, 'pbiId', person.pbi_id, 'flowExecutionId', person.flow_execution_id, 'parentId', person.parent_id, 'updatedAt', to_char(person.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) || case when ${coordinatorHandOffSql("person")} then jsonb_build_object('isCoordinatorHandOff', true) else '{}'::jsonb end order by person.id), '[]'::jsonb)
    from local_item person
    where person.assignee = 'human' and person.status in ('open', 'in-progress', 'blocked', 'draft') and not ${factProposalSql("person")} and person.id in (${named}))`;
}

/** The ids a task names as what it waits for, as a subquery of one column: its `dependsOn` and the ids in its "Waiting for XT-1, Q-1" and "Waiting for you: Q-1" holds, under the rules personItemsWaitedOn explains. The arguments are the task's `data`, `held_by` and `status`. */
export function personItemIdsNamedBy(data: SQL, heldBy: SQL, status: SQL): SQL {
  return sql`select named.id from jsonb_array_elements_text(case when jsonb_typeof(${data}->'dependsOn') = 'array' then ${data}->'dependsOn' else '[]'::jsonb end) as named(id) where ${status} in ('open', 'blocked')
      union all
      select regexp_split_to_table(substring(hold.reason from '^Waiting for (?:you: )?([A-Z]+(?:-\\d+)+(?:, [A-Z]+(?:-\\d+)+)*)'), ', ')
      from jsonb_array_elements_text(${heldBy}) as hold(reason)
      where (hold.reason ~ '^Waiting for [A-Z]+-\\d' and ${status} in ('open', 'blocked')) or (hold.reason like 'Waiting for you: %' and ${status} = 'open')`;
}

function dependenciesOf(data: unknown): string[] {
  const dependsOn = (data as { dependsOn?: unknown } | null)?.dependsOn;

  return Array.isArray(dependsOn) ? dependsOn.filter((id): id is string => typeof id === "string") : [];
}

// Which of the items are unsettled (the statuses that hold a task behind them, as the backend's TaskDependencies counts them); a fact
// proposal holds no task, so it never is.
async function openItemIds(db: PowerLoomDb, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) {
    return new Set();
  }

  const rows = await db.select({ id: localItem.id }).from(localItem).where(and(inArray(localItem.id, [...new Set(ids)]), inArray(localItem.status, ["open", "in-progress", "blocked", "draft"]), sql`not ${factProposalSql("local_item")}`));

  return new Set(rows.map((row) => row.id));
}

function definitionOf(json: unknown): FlowDefinition {
  return flowDefinitionSchema.parse(json);
}
