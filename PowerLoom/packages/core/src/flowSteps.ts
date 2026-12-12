import type { FlowExecutionStatus } from "@powerloom/db";
import { loopOfNode, roundOfKey, roundOfData } from "./flowLoops";
import { isWorkerNode } from "./flowPermissions";
import { flowKindOf } from "./models/FlowKind";
import type { FlowRoundTask } from "./models/FlowRoundTask";
import type { PersonItem } from "./models/PersonItem";
import { agentNodesOf, isOptionalOnly, type FlowAgentNode, type FlowDefinition } from "./models/FlowDefinition";
import { OPTIONAL_NOT_CALLED, type FlowExecutionStep, type FlowStepStatus } from "./models/FlowExecutionStep";

// What a flow task carries: its execution (the column `local_item.flow_execution_id`) and its node (`local_item.data`; the backend's FlowTaskData). A
// task an agent creates inside an execution for a node its own node calls is that node's task and carries the key
// "<execution>:<node>" too; any other task it creates inherits both from its parent (packages/agents commitCreatedTasks).
// A task of a loop's node (flowLoopsOf) also carries its round (`flowRound`), which a task created under it inherits.
export interface FlowMarkers {
  flowExecutionId: string;
  flowNodeId: string;
  flowRound?: number;
}

export function flowMarkersOf(item: { flowExecutionId: string | null; data: unknown }): FlowMarkers | null {
  const { flowExecutionId } = item;
  const { flowNodeId, flowRound } = (item.data as Partial<Record<keyof FlowMarkers, unknown>> | null) ?? {};

  if (typeof flowExecutionId !== "string" || typeof flowNodeId !== "string") {
    return null;
  }

  return typeof flowRound === "number" && Number.isInteger(flowRound) && flowRound >= 1 ? { flowExecutionId, flowNodeId, flowRound } : { flowExecutionId, flowNodeId };
}

/** A task of an execution, as the steps need it. */
export interface FlowTaskRow {
  id: string;
  kind: string;
  status: Exclude<FlowStepStatus, "pending" | "skipped" | typeof OPTIONAL_NOT_CALLED>;
  assignee: string;
  parentId: string | null;
  data: unknown;
  runs: number;
  lastRunId: number | null;
  /** Open again after a failed run or held with a reason: what a re-run reopens (the backend's TaskRerun.HasFailed). */
  hasFailed?: boolean;
  /** The dispatcher's reasons for holding the task; empty or left out while it isn't held. */
  heldBy?: string[];
  /** Whether an agent run of the task is active now; left out, an in-progress task counts as running (KI-013). */
  runActive?: boolean;
  /** Claimed by an agent less than 5 minutes ago: its run is on the way, so no run yet is not a stall; left out, false. */
  isStarting?: boolean;
  /** The items in its dependsOn that are still unsettled: the task can't start while any is; left out, none. */
  openDependencies?: string[];
  /** The open questions and human tasks it waits for (its dependsOn and the dispatcher's "Waiting for …" holds name them); left out, none. */
  waitsOnPeople?: PersonItem[];
  /** What a list row needs of the task when it is a person's own (a question or human task of the execution); left out for an agent task. */
  person?: PersonItem;
}

// The steps of an execution from its tasks, one per agent node in the definition's order (the backend's FlowSteps):
// the engine's task of the node (its key), else, for a node of a fixed flow fed only by optional edges, the task an upstream agent
// created for it: the first of the node's kind whose parent is a task of one of those predecessors.
export function flowStepsOf(executionId: string, status: FlowExecutionStatus, definition: FlowDefinition, tasks: readonly FlowTaskRow[]): FlowExecutionStep[] {
  const nodes = agentNodesOf(definition);
  const own = new Map<string, FlowTaskRow>();

  for (const node of nodes) {
    const latest = roundTasksOf(executionId, node.id, tasks).at(-1);

    if (latest) {
      own.set(node.id, latest.task);
    }
  }

  const optionalOnly = optionalOnlyNodeIds(definition);
  const byNode = new Map(own);

  for (const node of nodes) {
    if (byNode.has(node.id) || !optionalOnly.has(node.id)) continue;
    const parents = new Set(definition.edges.filter((edge) => edge.to === node.id && edge.kind === "optional").map((edge) => own.get(edge.from)?.id).filter((id): id is string => id !== undefined));
    const attributed = tasks.find((row) => row.status !== "deleted" && row.kind === node.kind && row.parentId !== null && parents.has(row.parentId) && !own.has(row.id));

    if (attributed) byNode.set(node.id, attributed);
  }

  return nodes.map((node) => stepOf(node, byNode.get(node.id) ?? null, untaskedStatusOf(status, definition, node.id, optionalOnly, byNode), tasks, loopOfNode(definition, node.id) !== null));
}

// Only a fixed flow's edges feed a node: an orchestrated flow's are permissions, so no task is attributed through them.
function optionalOnlyNodeIds(definition: FlowDefinition): Set<string> {
  if (flowKindOf(definition) !== "fixed") {
    return new Set();
  }

  return new Set(agentNodesOf(definition).filter((node) => isOptionalOnly(definition, node.id)).map((node) => node.id));
}

// A node without a task is still to come while the execution runs, unless it is a worker the entry only may call, or only optional
// calls lead to it and every caller is done without having called it.
function untaskedStatusOf(status: FlowExecutionStatus, definition: FlowDefinition, nodeId: string, optionalOnly: ReadonlySet<string>, byNode: ReadonlyMap<string, FlowTaskRow>): FlowStepStatus {
  if (status !== "running" || isWorkerNode(definition, nodeId)) {
    return "skipped";
  }

  return optionalOnly.has(nodeId) && areCallersSettled(definition, nodeId, optionalOnly, byNode, new Set([nodeId])) ? OPTIONAL_NOT_CALLED : "pending";
}

function areCallersSettled(definition: FlowDefinition, nodeId: string, optionalOnly: ReadonlySet<string>, byNode: ReadonlyMap<string, FlowTaskRow>, visited: ReadonlySet<string>): boolean {
  const callers = definition.edges.filter((edge) => edge.to === nodeId && edge.kind === "optional");

  return callers.length > 0 && callers.every((edge) => isCallerSettled(definition, edge.from, optionalOnly, byNode, visited));
}

// A caller is settled once its task is done, or when it has none and is itself optional-not-called (every one of its own callers settled).
function isCallerSettled(definition: FlowDefinition, callerId: string, optionalOnly: ReadonlySet<string>, byNode: ReadonlyMap<string, FlowTaskRow>, visited: ReadonlySet<string>): boolean {
  if (byNode.has(callerId)) {
    return byNode.get(callerId)?.status === "done";
  }

  return optionalOnly.has(callerId) && !visited.has(callerId) && areCallersSettled(definition, callerId, optionalOnly, byNode, new Set([...visited, callerId]));
}

/** Every round's task of a node (its key, plain for round 1, "<key>:r<n>" after): by round, then in the order the tasks were created (the order the rows come in). */
export function roundTasksOf(executionId: string, nodeId: string, tasks: readonly FlowTaskRow[]): FlowRoundTask[] {
  const found: (FlowRoundTask & { created: number })[] = [];

  tasks.forEach((task, created) => {
    const round = roundOfKey(keyOf(task.data), executionId, nodeId);

    if (round !== null) {
      found.push({ round, task, created });
    }
  });

  return found.sort((a, b) => a.round - b.round || a.created - b.created).map(({ round, task }) => ({ round, task }));
}

function stepOf(node: FlowAgentNode, task: FlowTaskRow | null, untasked: FlowStepStatus, tasks: readonly FlowTaskRow[], inLoop: boolean): FlowExecutionStep {
  if (!task) {
    return { nodeId: node.id, itemId: null, status: untasked, runs: 0, lastRunId: null, agent: node.agent, kind: node.kind };
  }

  const review = awaitedReview(task, tasks);
  const waitsOnTasks = agentTasksWaitedOn(task, tasks);

  return { nodeId: node.id, itemId: task.id, status: task.status, runs: task.runs, lastRunId: task.lastRunId, agent: agentOf(task.assignee) ?? node.agent, kind: task.kind, ...(inLoop ? { round: roundOfData(task.data) } : {}), ...(task.hasFailed ? { hasFailed: true } : {}), ...(review ? { awaitsApproval: review } : {}), ...(task.heldBy?.length ? { heldBy: task.heldBy } : {}), ...(task.waitsOnPeople?.length ? { waitsOnPeople: task.waitsOnPeople.map((item) => item.id) } : {}), ...(waitsOnTasks.length ? { waitsOnTasks } : {}) };
}

// The open dependencies of the task that are agent tasks of the execution: what the step waits for besides people.
function agentTasksWaitedOn(task: FlowTaskRow, tasks: readonly FlowTaskRow[]): string[] {
  const agentTaskIds = new Set(tasks.filter((other) => other.assignee !== "human").map((other) => other.id));

  return (task.openDependencies ?? []).filter((id) => agentTaskIds.has(id));
}

// With approval ask the engine makes a task depend on the review its predecessor handed to a person: until that review
// closes, the task waits for it.
function awaitedReview(task: FlowTaskRow, tasks: readonly FlowTaskRow[]): string | null {
  if (task.status !== "open" && task.status !== "blocked") {
    return null;
  }

  const dependsOn = (task.data as { dependsOn?: unknown } | null)?.dependsOn;
  const ids = Array.isArray(dependsOn) ? dependsOn : [];
  const review = tasks.find((row) => ids.includes(row.id) && row.kind === "human" && !CLOSED.includes(row.status));

  return review?.id ?? null;
}

const CLOSED: readonly string[] = ["done", "answered", "cancelled", "dismissed", "deleted"];

function keyOf(data: unknown): string | null {
  const key = (data as { key?: unknown } | null)?.key;

  return typeof key === "string" ? key : null;
}

// The pinned agent; a task for any agent of its kind ("agent:*") shows the node's.
function agentOf(assignee: string): string | null {
  const agent = assignee.startsWith("agent:") ? assignee.slice("agent:".length) : null;

  return agent === "*" ? null : agent;
}
