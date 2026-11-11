import type { FlowTaskRow } from "./flowSteps";
import type { ExecutionAttention } from "./models/ExecutionAttention";
import { isOpen } from "./tasks/items";

// A human task is assigned to "human" (core's isHumanWork); the dispatcher holds a task behind one with this reason.
const HUMAN = "human";
const WAITING_FOR_YOU = "Waiting for you";

/** The attention an execution needs, from its tasks (the same rows its steps come from). */
export function attentionOf(tasks: readonly FlowTaskRow[]): ExecutionAttention {
  const agentTasks = tasks.filter((task) => task.assignee !== HUMAN);

  return {
    runInProgress: agentTasks.some((task) => task.status === "in-progress"),
    startable: agentTasks.some(isStartable),
    waitingForItemId: tasks.find((task) => task.assignee === HUMAN && isOpen(task))?.id ?? null,
    heldReasons: [...new Set(agentTasks.filter((task) => task.status === "open").flatMap(otherHeldReasons))],
  };
}

function isStartable(task: FlowTaskRow): boolean {
  return task.status === "open" && (task.heldBy ?? []).length === 0;
}

function otherHeldReasons(task: FlowTaskRow): string[] {
  return (task.heldBy ?? []).filter((reason) => !reason.startsWith(WAITING_FOR_YOU));
}
