import { ANY_AGENT, HANDOFF_CONTEXT_KEY, handoffContextMarkdown, insertHandoff, nextGlobalItemId, nextItemId, nextScopedItemId, renderHumanTaskBody, vaultOfPbiSql, type FlowMarkers, type AnswerForm, type HumanTaskData, type ItemPrefix, type NewHandoff } from "@powerloom/core";
import { localItem, type PowerLoomDb } from "@powerloom/db";
import { and, count, eq, isNotNull, like } from "drizzle-orm";
import type { ActualizeTaskData } from "../techWriter/models/ActualizeTaskData";
import { FREE, dependenciesOfData, executionIsCancelled, nodeMarkers, pinnedAgentOf, placementOf, waitsOf, type FlowPlacement } from "./flowCalls";
import type { CreatedTask } from "./models/CreatedTask";
import type { TaskCommitContext } from "./models/TaskCommitContext";
import type { TaskTarget } from "./models/TaskTarget";
import { USER, targetOf } from "./taskTargets";
import { normalizeNotePath, notePathProblem } from "../techWriter/notePaths";
import { bodyWithDoneWhen } from "./taskBody";
import { answerIfAuto } from "../questions/autoAnswer";

const NEW_TASK = /^new:(\d+)$/;
const USER_ASSIGNEE = "human";

// Writes a successful run's created tasks in order, so a `new:<n>` dependency points at an id written before it. A task
// hand_off made gets its hand-off recorded with it. Inside a flow execution, a task for a node the creating node calls is
// the node's own task (flowCalls): created once, then joined by every other predecessor's hand-off. Nothing is written for a
// cancelled execution.
export async function commitCreatedTasks(db: PowerLoomDb, context: TaskCommitContext, tasks: CreatedTask[]): Promise<string[]> {
  if (await executionIsCancelled(db, context.flow)) {
    console.log(`${context.parentTaskId}: execution ${context.flow!.flowExecutionId} cancelled; nothing created`);

    return [];
  }

  const ids: string[] = [];

  for (const task of tasks) {
    ids.push(await commitTask(db, context, resolveTask(task, ids)));
  }

  return ids;
}

// The task with every `new:<n>` it names (its dependencies, its hand-off's items) replaced by the id written for it.
export function resolveTask(task: CreatedTask, written: readonly string[]): CreatedTask {
  const dependsOn = resolveTaskDependencies(task.dependsOn, written);

  if (!task.handoff) {
    return { ...task, dependsOn };
  }

  const refs = { ...task.handoff.package.refs, items: resolveTaskDependencies(task.handoff.package.refs.items, written) };

  return { ...task, dependsOn, handoff: { ...task.handoff, package: { ...task.handoff.package, refs } } };
}

async function commitTask(db: PowerLoomDb, context: TaskCommitContext, task: CreatedTask): Promise<string> {
  const placement = await placementOfTask(db, context, task);

  if (placement.kind === "attach") {
    await joinNodeTask(db, context, task, placement);

    return placement.taskId;
  }

  const id = await insertTask(db, context, task, placement);

  if (task.handoff) {
    await insertHandoff(db, newHandoffOf(context, task), id);
  }

  await answerAutoQuestion(db, context, task, id);

  return id;
}

// KI-011: on Auto the agent takes its question's safe recommendation itself, after its hand-off exists so that closes too.
async function answerAutoQuestion(db: PowerLoomDb, context: TaskCommitContext, task: CreatedTask, id: string): Promise<void> {
  if (task.assignee === USER && task.kind === "question") {
    await answerIfAuto(db, id, context.approval ?? "ask", { ...task, text: task.screenText === false ? undefined : [task.title, task.goal, task.reason].join(" ") }, context.runId);
  }
}

async function placementOfTask(db: PowerLoomDb, context: TaskCommitContext, task: CreatedTask): Promise<FlowPlacement> {
  if (task.assignee === USER) {
    return FREE;
  }

  const target = targetOf(task.assignee)!;

  return placementOf(db, context.flow, target.kind, target.scope !== "global", context.parentTaskId);
}

// The node already has an open task: this hand-off is another predecessor's, so the task waits for the sender too and
// reads its package. A create_task has no package; its goal stands for it.
async function joinNodeTask(db: PowerLoomDb, context: TaskCommitContext, task: CreatedTask, placement: Extract<FlowPlacement, { kind: "attach" }>): Promise<void> {
  const dependsOn = [...new Set([...dependenciesOfData(placement.data), ...waitsOf(task, context, placement)])];
  const handoff = task.handoff ?? { intent: "continue" as const, gate: "none" as const, package: { body: task.goal, refs: { results: [], items: [], notes: [] } } };

  await db.update(localItem).set({ data: { ...placement.data, dependsOn } }).where(eq(localItem.id, placement.taskId));
  await insertHandoff(db, newHandoffOf(context, { ...task, handoff }), placement.taskId);
}

// Agent tasks that agents created on the PBI so far: the per-PBI cap counts them across runs.
export async function countAgentCreatedTasks(db: PowerLoomDb, pbiId: number): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(localItem)
    .where(and(eq(localItem.pbiId, pbiId), isNotNull(localItem.createdByRun), like(localItem.assignee, "agent:%")));

  return Number(row?.total ?? 0);
}

export function resolveTaskDependencies(dependsOn: readonly string[], written: readonly string[]): string[] {
  return dependsOn.map((id) => {
    if (typeof id !== "string" || !id.trim()) throw new Error("Task dependency must be a non-empty ID");
    const created = NEW_TASK.exec(id);
    if (!id.startsWith("new:")) return id;
    const index = created ? Number(created[1]) : 0;
    const resolved = Number.isSafeInteger(index) && index > 0 ? written[index - 1] : undefined;
    if (typeof resolved !== "string" || !resolved.trim()) throw new Error(`Unresolved task dependency: ${id}; only earlier-created tasks may be referenced`);
    return resolved;
  });
}

function insertTask(db: PowerLoomDb, context: TaskCommitContext, task: CreatedTask, placement: FlowPlacement): Promise<string> {
  if (task.assignee === USER) {
    return task.kind === "question" ? insertQuestion(db, context, task) : insertUserTask(db, context, task);
  }

  const target = targetOf(task.assignee)!;

  return target.scope === "global" ? insertDocsTask(db, context, task, target, placement) : insertAgentTask(db, context, task, target, placement);
}

async function insertAgentTask(db: PowerLoomDb, context: TaskCommitContext, task: CreatedTask, target: TaskTarget, placement: FlowPlacement): Promise<string> {
  const id = await nextId(db, target.prefix as ItemPrefix, context.pbiId);
  const data = { ...decisionData(task), ...reposData(context), ...flowData(context), ...inheritedRound(context, placement), ...nodeData(context, placement), dependsOn: waitsOf(task, context, placement), depth: context.depth + 1 };

  await db.insert(localItem).values({ ...pbiItem(context, id), kind: target.kind, title: task.title, status: "open", assignee: pinnedAgentOf(placement) ?? ANY_AGENT, body: bodyWithDoneWhen(task.goal, task.doneWhen), data });

  return id;
}

// The node's markers, key and run config when the task is the called node's own; the task then goes to the agent the flow
// sets for the node (pinnedAgentOf), so it can't land with another agent of the kind.
function nodeData(context: TaskCommitContext, placement: FlowPlacement): object {
  return placement.kind === "node" && context.flow ? nodeMarkers(placement, context.flow) : {};
}

// Like the vault review's actualize tasks: numbered across the app and kept off the PBI, so a doc fix never holds it.
async function insertDocsTask(db: PowerLoomDb, context: TaskCommitContext, task: CreatedTask, target: TaskTarget, placement: FlowPlacement): Promise<string> {
  if (!task.docPath) throw new Error("Docs task needs a note path.");
  const path = normalizeNotePath(task.docPath);
  const problem = notePathProblem(path);
  if (problem) throw new Error(problem);
  const id = await nextGlobalItemId(db, "WT");
  const data: ActualizeTaskData = {
    key: `actualize:${context.docsVault}:${path}:RUN-${context.runId}`,
    mode: "actualize",
    vault: context.docsVault,
    path,
    project: path.split("/")[0],
    reasons: `${task.goal}\n\nWhy: ${task.reason}`,
    suspectFacts: task.evidence.map((item) => `${item.ref}: ${item.note}`),
    reviewTask: context.parentTaskId,
  };

  await db.insert(localItem).values({
    id, kind: target.kind, pbiId: null, vault: context.docsVault, parentId: context.parentTaskId, flowExecutionId: flowExecutionIdOf(context), title: task.title, status: "open", assignee: pinnedAgentOf(placement) ?? ANY_AGENT, body: bodyWithDoneWhen(task.goal, task.doneWhen), data: { ...data, ...decisionData(task), ...flowData(context), ...inheritedRound(context, placement) }, createdByRun: context.runId,
  });

  return id;
}

function insertUserTask(db: PowerLoomDb, context: TaskCommitContext, task: CreatedTask): Promise<string> {
  const human = { why: task.reason, solves: task.goal, steps: task.steps };

  return insertHumanTask(db, context, { title: task.title, body: humanTaskBodyOf(task, human), data: { ...human, ...formData(task), ...handoffContextData(context, task), ...decisionData(task) } });
}

// A task for a person, under the creating task and inside its flow execution, if it has one.
export async function insertHumanTask(db: PowerLoomDb, context: TaskCommitContext, task: { title: string; body: string; data: object }): Promise<string> {
  const id = await nextId(db, "HT", context.pbiId);

  await db.insert(localItem).values({ ...pbiItem(context, id), kind: "human", title: task.title, status: "open", assignee: USER_ASSIGNEE, body: task.body, data: { ...task.data, ...flowData(context), ...inheritedRound(context) } });

  return id;
}

async function insertQuestion(db: PowerLoomDb, context: TaskCommitContext, task: CreatedTask): Promise<string> {
  const id = await nextId(db, "Q", context.pbiId);
  const data = { why: task.reason, options: task.options, ...recommendedData(task), ...formData(task), ...handoffContextData(context, task), ...decisionData(task), ...flowData(context), ...inheritedRound(context) };

  await db.insert(localItem).values({ ...pbiItem(context, id), kind: "question", title: task.title, status: "open", assignee: USER_ASSIGNEE, body: task.goal, data });

  return id;
}

// The form a person answers with, kept in the item's data next to its steps or options.
function formData(task: CreatedTask): { form?: AnswerForm } {
  return task.form ? { form: task.form } : {};
}

function humanTaskBodyOf(task: CreatedTask, human: HumanTaskData): string {
  const criteria = [`## Done when\n\n${task.doneWhen}`, ...(task.outOfScope ? [`## Out of scope\n\n${task.outOfScope}`] : [])].join("\n\n");

  return `${renderHumanTaskBody(human)}\n\n${criteria}`;
}

// The hand-off's package, rendered as the agents read it, is kept apart from the person's item: its body stays the short
// template text and the UI shows the package collapsed as Context. The next run reads the package from the hand-off row.
function handoffContextData(context: TaskCommitContext, task: CreatedTask): { handoffContext?: string } {
  return task.handoff ? { [HANDOFF_CONTEXT_KEY]: handoffContextMarkdown(newHandoffOf(context, task)) } : {};
}

function recommendedData(task: CreatedTask): { recommended?: string } {
  return task.recommended ? { recommended: task.recommended } : {};
}

// The hand-off a task carries, sent by the creating task's run.
function newHandoffOf(context: TaskCommitContext, task: CreatedTask): NewHandoff {
  const handoff = task.handoff!;

  return { from: { taskId: context.parentTaskId, agent: context.agent, runId: context.runId }, toKind: targetKindOf(task), intent: handoff.intent, gate: handoff.gate, package: handoff.package };
}

function targetKindOf(task: CreatedTask): NewHandoff["toKind"] {
  if (task.assignee !== USER) {
    return "agent";
  }

  return task.kind === "question" ? "question" : "human";
}

// A task created inside a flow execution carries the execution (the column) and the node (its data) of the task that created
// it (PowerLoom Flow phase 2): the Flow app shows it with the execution, and the engine waits for it to close before the
// execution is done.
function flowExecutionIdOf(context: TaskCommitContext): string | null {
  return context.flow?.flowExecutionId ?? null;
}

function flowData(context: TaskCommitContext): Partial<Pick<FlowMarkers, "flowNodeId">> {
  return context.flow ? { flowNodeId: context.flow.flowNodeId } : {};
}

// A task created for something other than a node of the flow (a plain task, a human task or a question under a loop's node) stays in the round of the task that made it.
function inheritedRound(context: TaskCommitContext, placement: FlowPlacement = FREE): { flowRound?: number } {
  return placement.kind !== "node" && context.flow?.flowRound ? { flowRound: context.flow.flowRound } : {};
}

// A task without a PBI names its own repos (the Tasks page's choice); one an agent creates inherits its run's.
function reposData(context: TaskCommitContext): { repos?: string[] } {
  return context.pbiId === null ? { repos: context.repos ?? [] } : {};
}

function pbiItem(context: TaskCommitContext, id: string) {
  return { id, pbiId: context.pbiId, vault: context.pbiId === null ? context.vault : vaultOfPbiSql(context.pbiId), parentId: context.parentTaskId, flowExecutionId: flowExecutionIdOf(context), createdByRun: context.runId };
}

// Per PBI (`AT-36756-002`), or across the app for a task without one (`AT-004`), as access requests do.
export function nextId(db: PowerLoomDb, prefix: ItemPrefix, pbiId: number | null): Promise<string> {
  return pbiId === null ? nextScopedItemId(db, `${prefix}-`) : nextItemId(db, prefix, pbiId);
}

// Why the task exists and what it holds: kept on every created item (framework P9; Ready for dev reads `blocking`).
function decisionData(task: CreatedTask) {
  return { reason: task.reason, evidence: task.evidence, blocking: task.blocking, dependsOn: task.dependsOn, outOfScope: task.outOfScope, effort: task.effort };
}
