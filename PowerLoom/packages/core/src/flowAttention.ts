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
    waitingForItemId: tasks.find((task) => task.assignee === HUMAN && isOpen(task))?.id ?? heldForYou(agentTasks),
    heldReasons: [...new Set(agentTasks.filter((task) => task.status === "open").flatMap(otherHeldReasons))],
  };
}

// A question or human task an agent's run asked belongs to the PBI, not the execution: the dispatcher names it in the
// agent task's "Waiting for you: Q-1, HT-2" hold.
function heldForYou(agentTasks: readonly FlowTaskRow[]): string | null {
  const reason = agentTasks.filter((task) => task.status === "open").flatMap((task) => task.heldBy ?? []).find((held) => held.startsWith(`${WAITING_FOR_YOU}:`));

  return reason ? reason.slice(WAITING_FOR_YOU.length + 1).split(",")[0].trim() || null : null;
}

function isStartable(task: FlowTaskRow): boolean {
  return task.status === "open" && (task.heldBy ?? []).length === 0;
}

function otherHeldReasons(task: FlowTaskRow): string[] {
  return (task.heldBy ?? []).filter((reason) => !reason.startsWith(WAITING_FOR_YOU));
}
