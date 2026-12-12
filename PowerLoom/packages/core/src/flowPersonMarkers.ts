import { roundTasksOf, type FlowTaskRow } from "./flowSteps";
import type { FlowExecutionStep } from "./models/FlowExecutionStep";
import type { PersonItem } from "./models/PersonItem";

/** Puts each open person item an execution waits for on the step that asked it, else on the step that waits for it (`personItemsShown`). */
export function withPersonItemsShown(executionId: string, steps: readonly FlowExecutionStep[], tasks: readonly FlowTaskRow[], waitingFor: readonly PersonItem[]): FlowExecutionStep[] {
  const nodeOfTask = nodeOfStepTasks(executionId, steps, tasks);
  const tasksById = new Map(tasks.map((task) => [task.id, task]));
  const nodeOfItem = waitingFor.map((item) => askingNodeOf(item, nodeOfTask, tasksById, tasks.length) ?? waitingNodeOf(item, steps));

  return steps.map((step) => withItemsShown(step, waitingFor.filter((_, index) => nodeOfItem[index] === step.nodeId)));
}

function withItemsShown(step: FlowExecutionStep, items: readonly PersonItem[]): FlowExecutionStep {
  return items.length === 0 ? step : { ...step, personItemsShown: items.map((item) => item.id) };
}

// The node of every task that stands for a step in any round, not only the round the step shows.
function nodeOfStepTasks(executionId: string, steps: readonly FlowExecutionStep[], tasks: readonly FlowTaskRow[]): Map<string, string> {
  const entries = steps.flatMap((step) => roundTasksOf(executionId, step.nodeId, tasks).map((round): [string, string] => [round.task.id, step.nodeId]));

  return new Map(entries);
}

// The node whose task asked the item: its parent, or the nearest ancestor, that is a step's task. Bad data with a parent cycle ends after as many hops as there are tasks.
function askingNodeOf(item: PersonItem, nodeOfTask: ReadonlyMap<string, string>, tasksById: ReadonlyMap<string, FlowTaskRow>, hopLimit: number): string | undefined {
  let ancestor = tasksById.get(item.parentId ?? "");
  let hops = 0;

  while (ancestor !== undefined && !nodeOfTask.has(ancestor.id) && hops < hopLimit) {
    ancestor = tasksById.get(ancestor.parentId ?? "");
    hops++;
  }

  return nodeOfTask.get(ancestor?.id ?? "");
}

function waitingNodeOf(item: PersonItem, steps: readonly FlowExecutionStep[]): string | undefined {
  return steps.find((step) => step.waitsOnPeople?.includes(item.id))?.nodeId;
}
