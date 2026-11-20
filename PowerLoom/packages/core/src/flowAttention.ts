import type { FlowTaskRow } from "./flowSteps";
import type { ExecutionAttention } from "./models/ExecutionAttention";
import { isOpen } from "./tasks/items";

// A human task is assigned to "human" (core's isHumanWork); the dispatcher holds a task behind one with this reason.
const HUMAN = "human";
const WAITING_FOR_YOU = "Waiting for you";
const BLOCKED = "Blocked";

/** The attention an execution needs, from its tasks (the same rows its steps come from). */
export function attentionOf(tasks: readonly FlowTaskRow[]): ExecutionAttention {
  const agentTasks = tasks.filter((task) => task.assignee !== HUMAN);
  const attention = {
    runInProgress: agentTasks.some(hasActiveRun),
    startable: agentTasks.some(isStartable),
    waitingForItemId: isOver(agentTasks) ? null : tasks.find((task) => task.assignee === HUMAN && isOpen(task))?.id ?? heldForYou(agentTasks),
    heldReasons: [...new Set(agentTasks.filter(isHeld).flatMap(heldReasonsOf))],
  };

  return { ...attention, isStalled: isStalled(agentTasks, attention) };
}

// Running means an agent run is active (KI-013): a task marked in progress whose run ended, or that has none, is not running.
function hasActiveRun(task: FlowTaskRow): boolean {
  return task.status === "in-progress" && task.runActive !== false;
}

// Every task an agent had was cancelled, dismissed or deleted by a person: nothing is left for anyone to wait for, so its open
// questions don't make the execution "wait for you".
function isOver(agentTasks: readonly FlowTaskRow[]): boolean {
  return agentTasks.length > 0 && agentTasks.every((task) => PERSON_ENDED.includes(task.status));
}

const PERSON_ENDED: readonly string[] = ["cancelled", "dismissed", "deleted"];

function isStalled(agentTasks: readonly FlowTaskRow[], attention: Omit<ExecutionAttention, "isStalled">): boolean {
  const hasOpenWork = agentTasks.some((task) => task.status === "open" || task.status === "in-progress");
  const hasOpenHold = agentTasks.some((task) => task.status === "open" && heldReasonsOf(task).length > 0);

  return hasOpenWork && !attention.runInProgress && !attention.startable && attention.waitingForItemId === null && !hasOpenHold;
}

// An open task the dispatcher holds, or a task the agent runner marked blocked (its reason is in held_by).
function isHeld(task: FlowTaskRow): boolean {
  return task.status === "open" || task.status === "blocked";
}

// A question or human task an agent's run asked belongs to the PBI, not the execution: the dispatcher names it in the
// agent task's "Waiting for you: Q-1, HT-2" hold.
function heldForYou(agentTasks: readonly FlowTaskRow[]): string | null {
  const reason = agentTasks.filter((task) => task.status === "open").flatMap((task) => task.heldBy ?? []).find((held) => held.startsWith(`${WAITING_FOR_YOU}:`));

  return reason ? reason.slice(WAITING_FOR_YOU.length + 1).split(",")[0].trim() || null : null;
}

function isStartable(task: FlowTaskRow): boolean {
  return task.status === "open" && (task.heldBy ?? []).length === 0 && (task.openDependencies ?? []).length === 0;
}

// The dispatcher's own reasons, and the open items it depends on when it has no reason recorded (the dispatcher holds it without saying).
function heldReasonsOf(task: FlowTaskRow): string[] {
  const reasons = (task.heldBy ?? []).filter((reason) => !reason.startsWith(WAITING_FOR_YOU));
  const dependencies = task.openDependencies ?? [];

  if (reasons.length === 0 && dependencies.length > 0 && (task.heldBy ?? []).length === 0) {
    return [`Waiting for ${dependencies.join(", ")}`];
  }

  return reasons.length === 0 && task.status === "blocked" ? [BLOCKED] : reasons;
}
