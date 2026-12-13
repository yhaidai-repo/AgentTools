import { ANY_AGENT, APPROVE_OPTION, HANDOFF_CONTEXT_KEY, handoffContextMarkdown, questionFormOf, renderHumanTaskBody, type AnswerForm, type HumanTaskData, type NewHandoff, type ActionApprovalMark, type WorkerApprovalMark, type RunStep } from "@powerloom/core";
import { localItem, type PowerLoomDb } from "@powerloom/db";
import { and, count, eq, isNotNull, like } from "drizzle-orm";
import { commitRunOutputs } from "../outputs/commitRunOutputs";
import type { CommittedOutputs } from "../outputs/models/CommittedOutputs";
import type { RunOutput } from "../outputs/models/RunOutput";
import { answerSpecOf } from "../questions/autoAnswer";
import type { ActualizeTaskData } from "../techWriter/models/ActualizeTaskData";
import { normalizeNotePath, notePathProblem } from "../techWriter/notePaths";
import { inheritedApproval } from "./inheritedApproval";
import { isApprovalReview } from "./isApprovalReview";
import { explicitRunModelData, runModelData } from "./runModelData";
import { flowData, flowExecutionIdOf, inheritedRound } from "./taskFlowData";
import { flowSpecOf, placementKindOf, type FlowPlacementPlan } from "./flowPlacement";
import { workerHandOffHold } from "./workerHandOffHold";
import type { CreatedTask } from "./models/CreatedTask";
import type { PartialResultMark } from "./models/PartialResultMark";
import type { TaskCommitContext } from "./models/TaskCommitContext";
import type { TaskTarget } from "./models/TaskTarget";
import { bodyWithDoneWhen } from "./taskBody";
import { USER, targetOf } from "./taskTargets";

const NEW_TASK = /^new:(\d+)$/;
export const USER_ASSIGNEE = "human";

// The n-th task a commit creates is named `new:<n>` for the tasks after it and for what the run's writers say about it
// (PowerLoom puts its id there), as the agent wrote it.
export const taskAlias = (index: number): string => `new:${index + 1}`;

export interface ItemSpecInput {
  alias?: string | null;
  prefix: string;
  pbiId: number | null;
  kind: string;
  vault: string | null;
  parentId: string | null;
  flowExecutionId?: string | null;
  title: string;
  status: string;
  assignee: string;
  body: string | null;
  data: object;
  output?: boolean;
  createdByRun?: boolean;
  uniqueKey?: boolean;
  waits?: string[] | null;
  flow?: object | null;
  attach?: { kind: string; excludeTaskId: string | null } | null;
  handoff?: object | null;
  autoAnswer?: object | null;
}

/** The outputs that write a run's created tasks, in order, for PowerLoom to number and place (nothing is written for a cancelled execution). */
export async function createdTaskOutputs(db: PowerLoomDb, context: TaskCommitContext, tasks: CreatedTask[], firstIndex = 0): Promise<RunOutput[]> {
  checkDependencies(tasks);

  const items: object[] = [];

  for (const [index, task] of tasks.entries()) {
    items.push(await itemOfTask(db, context, task, taskAlias(firstIndex + index)));
  }

  return items.length === 0 ? [] : [{ kind: "items", payload: { executionId: context.flow?.flowExecutionId ?? null, items } }];
}

/** The agent tasks that carry the run's work on wait for the items it asked (see ItemDependenciesOutputHandler). */
export function askedDependencyOutputs(tasks: CreatedTask[], firstIndex = 0): RunOutput[] {
  const asked = tasks.flatMap((task, index) => (task.handoff?.intent === "ask" ? [taskAlias(firstIndex + index)] : []));
  const receivers = tasks.flatMap((task, index) => (task.assignee !== USER && ["continue", "return"].includes(task.handoff?.intent ?? "") ? [taskAlias(firstIndex + index)] : []));

  return asked.length > 0 && receivers.length > 0 ? [{ kind: "item-dependencies", payload: { itemIds: receivers, add: asked } }] : [];
}

/** Writes created tasks now, in one step of their own; returns their ids in order (none for a cancelled execution). */
export async function commitCreatedTasks(db: PowerLoomDb, powerloomUrl: string, step: RunStep, context: TaskCommitContext, tasks: CreatedTask[], fetcher?: typeof fetch): Promise<string[]> {
  const outputs = [...(await createdTaskOutputs(db, context, tasks)), ...askedDependencyOutputs(tasks)];

  return outputs.length === 0 ? [] : idsOf(await commitRunOutputs(powerloomUrl, context.runId, step, outputs, fetcher));
}

/** The ids the items output of a step answered, in order, without the ones skipped. */
export function idsOf(committed: CommittedOutputs): string[] {
  const items = committed.results[0] as { ids: (string | null)[] } | null;

  return (items?.ids ?? []).filter((id): id is string => id !== null);
}

// Only earlier-created tasks may be named: `new:<n>` for n at most the tasks before this one.
export function checkDependencies(tasks: readonly CreatedTask[]): void {
  tasks.forEach((task, index) => {
    for (const reference of [...task.dependsOn, ...(task.handoff?.package.refs.items ?? [])]) {
      checkReference(reference, index);
    }
  });
}

function checkReference(id: unknown, index: number): void {
  if (typeof id !== "string" || !id.trim()) {
    throw new Error("Task dependency must be a non-empty ID");
  }

  const created = NEW_TASK.exec(id);
  const earlier = created ? Number(created[1]) : 0;

  if (id.startsWith("new:") && !(Number.isSafeInteger(earlier) && earlier > 0 && earlier <= index)) {
    throw new Error(`Unresolved task dependency: ${id}; only earlier-created tasks may be referenced`);
  }
}

async function itemOfTask(db: PowerLoomDb, context: TaskCommitContext, task: CreatedTask, alias: string): Promise<object> {
  if (task.assignee === USER) {
    return task.kind === "question" ? questionItem(context, task, alias) : userTaskItem(context, task, alias);
  }

  const target = targetOf(task.assignee)!;
  const plan = await flowSpecOf(db, context, task, target);
  const item = target.scope === "global" ? docsTaskItem(context, task, target, plan, alias) : agentTaskItem(context, task, target, plan, alias);

  return plan.handOffTo && plan.handOffNames ? workerHandOffHold({ context, task, node: plan.handOffTo, names: plan.handOffNames, item, alias, vault: vaultOf(context), packageMarkdown: task.handoff ? handoffContextMarkdown(newHandoffOf(context, task)) : null }) : item;
}

// Inside a flow a node's task inherits from the execution's target (flowSpecOf puts it in the node's data), anywhere else from the creating task.
function modelOf(context: TaskCommitContext, task: CreatedTask, placed: boolean) {
  return placed ? explicitRunModelData(task) : runModelData(context, task);
}

function agentTaskItem(context: TaskCommitContext, task: CreatedTask, target: TaskTarget, plan: FlowPlacementPlan, alias: string): ItemSpecInput {
  const placed = placementKindOf(plan) !== "free";
  const data = { ...decisionData(task), ...reposData(context), ...modelOf(context, task, placed), ...flowData(context), ...inheritedApproval(context), ...(placed ? {} : { ...inheritedRound(context), dependsOn: task.dependsOn }), depth: context.depth + 1 };

  return {
    alias, prefix: target.prefix, pbiId: context.pbiId, kind: target.kind, vault: vaultOf(context), parentId: context.parentTaskId, flowExecutionId: flowExecutionIdOf(context), title: task.title, status: "open", assignee: ANY_AGENT,
    body: bodyWithDoneWhen(task.goal, task.doneWhen), data, output: true, createdByRun: true, waits: placed ? waitsOf(task, context, plan) : null, flow: plan.spec, handoff: handoffOf(context, task), autoAnswer: null,
  };
}

// Like the vault review's actualize tasks: numbered across the app and kept off the PBI, so a doc fix never holds it.
function docsTaskItem(context: TaskCommitContext, task: CreatedTask, target: TaskTarget, plan: FlowPlacementPlan, alias: string): ItemSpecInput {
  if (!task.docPath) {
    throw new Error("Docs task needs a note path.");
  }

  const path = normalizeNotePath(task.docPath);
  const problem = notePathProblem(path);

  if (problem) {
    throw new Error(problem);
  }

  const actualize: ActualizeTaskData = {
    key: `actualize:${context.docsVault}:${path}:RUN-${context.runId}`,
    mode: "actualize",
    vault: context.docsVault,
    path,
    project: path.split("/")[0],
    reasons: `${task.goal}\n\nWhy: ${task.reason}`,
    suspectFacts: task.evidence.map((item) => `${item.ref}: ${item.note}`),
    reviewTask: context.parentTaskId,
  };
  const placed = placementKindOf(plan) !== "free";

  return {
    alias, prefix: "WT", pbiId: null, kind: target.kind, vault: context.docsVault, parentId: context.parentTaskId, flowExecutionId: flowExecutionIdOf(context), title: task.title, status: "open", assignee: ANY_AGENT, body: bodyWithDoneWhen(task.goal, task.doneWhen),
    data: { ...actualize, ...decisionData(task), ...modelOf(context, task, placed), ...flowData(context), ...inheritedApproval(context), ...(placed ? {} : inheritedRound(context)) }, output: true, createdByRun: true, waits: placed ? waitsOf(task, context, plan) : null, flow: plan.spec, handoff: handoffOf(context, task), autoAnswer: null,
  };
}

function userTaskItem(context: TaskCommitContext, task: CreatedTask, alias: string): ItemSpecInput {
  const human = { why: task.reason, solves: task.goal, steps: task.steps };

  const item = humanItem(context, { title: task.title, body: humanTaskBodyOf(task, human), data: { ...human, ...formData(task), ...handoffContextData(context, task), ...decisionData(task) }, alias, handoff: handoffOf(context, task) });

  return { ...item, autoAnswer: reviewAnswerOf(context, task) };
}

// An Auto run needs nobody's approval, so a review that gates what follows is approved at once. Any other task for a person is an
// action only they can take, so it waits.
function reviewAnswerOf(context: TaskCommitContext, task: CreatedTask): object | null {
  return isApprovalReview(task) ? answerSpecOf(context.approval ?? "ask", { options: [], recommended: APPROVE_OPTION, form: task.form }) : null;
}

/** A task for a person, under the creating task and inside its flow execution, if it has one. */
export function humanItem(context: TaskCommitContext, task: { title: string; body: string; data: object; alias?: string; handoff?: object | null }): ItemSpecInput {
  return {
    alias: task.alias ?? null, prefix: "HT", pbiId: context.pbiId, kind: "human", vault: vaultOf(context), parentId: context.parentTaskId, flowExecutionId: flowExecutionIdOf(context), title: task.title, status: "open", assignee: USER_ASSIGNEE, body: task.body,
    data: { ...task.data, ...flowData(context), ...inheritedRound(context) }, output: true, createdByRun: true, handoff: task.handoff ?? null,
  };
}

/** Writes one task for a person now, in a step of its own; returns its id (null for a cancelled execution). */
export async function insertHumanTask(powerloomUrl: string, step: RunStep, context: TaskCommitContext, task: { title: string; body: string; data: object }, fetcher?: typeof fetch): Promise<string> {
  const item = humanItem(context, task);
  const committed = await commitRunOutputs(powerloomUrl, context.runId, step, [{ kind: "items", payload: { executionId: context.flow?.flowExecutionId ?? null, items: [item] } }], fetcher);

  return idsOf(committed)[0] ?? "";
}

// Every question with options is answered with controls (KI-027): one without a form of its own gets its options as one.
function questionItem(context: TaskCommitContext, created: CreatedTask, alias: string): ItemSpecInput {
  const task = { ...created, form: questionFormOf(created.form, created.options) };
  const data = { why: task.reason, options: task.options, ...recommendedData(task), ...userDecidesData(task), ...formData(task), ...handoffContextData(context, task), ...workerApprovalData(task), ...actionApprovalData(task), ...partialResultData(task), ...decisionData(task), ...flowData(context), ...inheritedRound(context) };

  return {
    alias, prefix: "Q", pbiId: context.pbiId, kind: "question", vault: vaultOf(context), parentId: context.parentTaskId, flowExecutionId: flowExecutionIdOf(context), title: task.title, status: "open", assignee: USER_ASSIGNEE, body: task.goal, data, output: true, createdByRun: true,
    handoff: handoffOf(context, task), autoAnswer: answerSpecOf(context.approval ?? "ask", task),
  };
}

// The vault of the item: a task without a PBI lives in the creating task's vault; one of a PBI takes the PBI's (PowerLoom reads it).
export function vaultOf(context: TaskCommitContext): string | null {
  return context.pbiId === null ? context.vault : null;
}

// The form a person answers with, kept in the item's data next to its steps or options.
function formData(task: CreatedTask): { form?: AnswerForm } {
  return task.form ? { form: task.form } : {};
}

function workerApprovalData(task: CreatedTask): { workerApproval?: WorkerApprovalMark } {
  return task.workerApproval ? { workerApproval: task.workerApproval } : {};
}

function actionApprovalData(task: CreatedTask): { actionApproval?: ActionApprovalMark } {
  return task.actionApproval ? { actionApproval: task.actionApproval } : {};
}

function partialResultData(task: CreatedTask): { partialResult?: PartialResultMark } {
  return task.partialResult ? { partialResult: task.partialResult } : {};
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

function userDecidesData(task: CreatedTask): { userDecides?: true } {
  return task.userDecides ? { userDecides: true } : {};
}

// The hand-off a task carries, sent by the creating task's run.
export function newHandoffOf(context: TaskCommitContext, task: CreatedTask): NewHandoff {
  const handoff = task.handoff!;

  return { from: { taskId: context.parentTaskId, agent: context.agent, runId: context.runId }, toKind: targetKindOf(task), intent: handoff.intent, gate: handoff.gate, package: handoff.package };
}

/** The hand-off row PowerLoom writes with the item (it joins the node's open task, or a continue hand-off carrying the goal, when there is none). */
export function handoffOf(context: TaskCommitContext, task: CreatedTask): object | null {
  if (!task.handoff) {
    return null;
  }

  return handoffRowOf(newHandoffOf(context, task));
}

export function handoffRowOf(handoff: NewHandoff): object {
  return { fromTaskId: handoff.from.taskId, fromAgent: handoff.from.agent, toKind: handoff.toKind, intent: handoff.intent, gate: handoff.gate, body: handoff.package.body, refs: handoff.package.refs };
}

function targetKindOf(task: CreatedTask): NewHandoff["toKind"] {
  if (task.assignee !== USER) {
    return "agent";
  }

  return task.kind === "question" ? "question" : "human";
}

// A task without a PBI names its own repos (the Tasks page's choice); one an agent creates inherits its run's.
function reposData(context: TaskCommitContext): { repos?: string[] } {
  return context.pbiId === null ? { repos: context.repos ?? [] } : {};
}

// What the task waits for besides what its placement adds: its own dependencies and the sender it joins (a sender that only asks is
// waiting for the task itself, as an orchestrated flow's entry is for every task it calls a worker with).
function waitsOf(task: CreatedTask, context: TaskCommitContext, plan: FlowPlacementPlan): string[] {
  const joinsSender = task.handoff !== null && task.handoff.intent !== "ask" && !plan.isWorkerCall;

  return [...new Set([...task.dependsOn, ...(joinsSender ? [context.parentTaskId] : [])])];
}

// Agent tasks that agents created on the PBI so far: the per-PBI cap counts them across runs.
export async function countAgentCreatedTasks(db: PowerLoomDb, pbiId: number): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(localItem)
    .where(and(eq(localItem.pbiId, pbiId), isNotNull(localItem.createdByRun), like(localItem.assignee, "agent:%")));

  return Number(row?.total ?? 0);
}

// Why the task exists and what it holds: kept on every created item (framework P9; Ready for dev reads `blocking`).
function decisionData(task: CreatedTask) {
  return { reason: task.reason, evidence: task.evidence, blocking: task.blocking, dependsOn: task.dependsOn, outOfScope: task.outOfScope, effort: task.effort };
}
