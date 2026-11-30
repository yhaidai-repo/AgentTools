import { flowStepsOf, type FlowTaskRow } from "@powerloom/core/src/flowSteps";
import type { FlowDefinition } from "@powerloom/core/src/models/FlowDefinition";
import type { FlowExecutionStep } from "@powerloom/core/src/models/FlowExecutionStep";
import { activityTimeOf } from "@powerloom/core/src/tasks/taskActivityTime";
import { isHumanWork, taskBucket } from "@powerloom/core/src/tasks/taskLooks";
import { agentColorOf, type AgentColorSource } from "@powerloom/ui";
import type { AgentBlockStep } from "@/models/AgentBlockStep";
import type { BlockStep } from "@/models/BlockStep";
import type { HumanBlockStep } from "@/models/HumanBlockStep";
import type { HumanItemKind } from "@/models/HumanItemKind";
import type { StepAgents } from "@/models/StepAgents";
import type { TaskBlockRow } from "@/models/TaskBlockRow";
import type { TaskBlockTask } from "@/models/TaskBlockTask";
import { isOptionalNotCalled } from "./optionalSteps";
import { isUncalledWorker } from "./orchestratedSteps";
import { topologicalOrder } from "./stations";

/** The agent steps of an execution in the order the flow runs them (as the stations line), each followed by the human tasks of its node; human tasks of no step come last. A step only optional connections reach shows once it has a task, as does a worker of an orchestrated flow. */
export function blockStepsOf(row: Pick<TaskBlockRow, "id" | "status" | "tasks">, definition: FlowDefinition, agents: StepAgents): BlockStep[] {
  const steps = orderedSteps(flowStepsOf(row.id, row.status, definition, row.tasks.map(flowTaskRowOf)), definition).filter((step) => !isUnreachedOptional(step, definition) && !isUncalledWorker(definition, step));
  const tasks = new Map(row.tasks.map((task) => [task.id, task]));
  const humans = humanTasksOf(row.tasks, steps);
  const nodeIds = new Set(steps.map((step) => step.nodeId));
  const placed = steps.flatMap((step, index) => [agentStepOf(step, index + 1, tasks.get(step.itemId ?? ""), agents), ...humansAfter(step.nodeId, humans)]);

  return [...placed, ...humans.filter((task) => !nodeIds.has(task.nodeId ?? "")).map(humanStepOf)];
}

// A step only optional connections lead to may never run (user decision 2026-11-12): while it has no task it is left out,
// so the block shows what the execution does, not every agent it might call.
function isUnreachedOptional(step: FlowExecutionStep, definition: FlowDefinition): boolean {
  const incoming = definition.edges.filter((edge) => edge.to === step.nodeId);

  return (step.status === "pending" || isOptionalNotCalled(step.status)) && incoming.length > 0 && incoming.every((edge) => edge.kind === "optional");
}

/** Core's steps (one per agent node) in the definition's run order. */
function orderedSteps(steps: FlowExecutionStep[], definition: FlowDefinition): FlowExecutionStep[] {
  const byNode = new Map(steps.map((step) => [step.nodeId, step]));

  return topologicalOrder(definition).flatMap((nodeId) => byNode.get(nodeId) ?? []);
}

export function stepAgentsOf(palette: { agents: readonly { id: string; label: string }[]; colors: readonly AgentColorSource[] }): StepAgents {
  return { labels: new Map(palette.agents.map((agent) => [agent.id, agent.label])), colors: palette.colors };
}

function flowTaskRowOf(task: TaskBlockTask): FlowTaskRow {
  return { id: task.id, kind: task.kind, status: task.status, assignee: task.assignee, parentId: task.parentId, data: task.data, runs: task.runs.length, lastRunId: task.runs[0]?.id ?? null };
}

// A person's tasks, questions and findings that are not a step's own task; a deleted one is gone from the page, as from the shared list.
function humanTasksOf(tasks: readonly TaskBlockTask[], steps: readonly FlowExecutionStep[]): TaskBlockTask[] {
  const stepTaskIds = new Set(steps.map((step) => step.itemId));

  return tasks.filter((task) => isHumanWork(task) && task.status !== "deleted" && !stepTaskIds.has(task.id));
}

function humansAfter(nodeId: string, humans: readonly TaskBlockTask[]): HumanBlockStep[] {
  return humans.filter((task) => task.nodeId === nodeId).map(humanStepOf);
}

function agentStepOf(step: FlowExecutionStep, number: number, task: TaskBlockTask | undefined, agents: StepAgents): AgentBlockStep {
  return {
    type: "agent",
    key: step.nodeId,
    number,
    taskId: step.itemId,
    taskTitle: task?.title ?? null,
    isTaskDeleted: task?.status === "deleted",
    agentLabel: agents.labels.get(step.agent) ?? step.agent,
    color: agentColorOf(agents.colors, step.agent),
    status: step.status,
    bucket: task ? taskBucket(task) : null,
    runs: task?.runs ?? [],
    updatedAt: task ? new Date(activityTimeOf(task)).toISOString() : null,
  };
}

function humanStepOf(task: TaskBlockTask): HumanBlockStep {
  return { type: "human", kind: humanKindOf(task.kind), key: task.id, taskId: task.id, title: task.title, status: task.status, bucket: taskBucket(task), updatedAt: task.updatedAt };
}

function humanKindOf(kind: string): HumanItemKind {
  return kind === "question" || kind === "finding" ? kind : "human";
}
