import { isFactProposal } from "./facts/factProposals";
import { isCoordinatorHandOff } from "./flowHandOffs";
import type { FlowTaskRow } from "./flowSteps";
import { flowApprovalOf, type FlowDefinition } from "./models/FlowDefinition";
import { flowKindOf } from "./models/FlowKind";
import type { ExecutionAttention } from "./models/ExecutionAttention";
import type { PersonItem } from "./models/PersonItem";

// A human task is assigned to "human" (core's isHumanWork); the dispatcher holds a task behind one with this reason.
const HUMAN = "human";
const WAITING_FOR_YOU = "Waiting for you";
const BLOCKED = "Blocked";

/** The attention an execution needs, from its tasks (the same rows its steps come from); `isFollowUpForPerson` is the engine's IsFollowUpForPerson. */
export function attentionOf(tasks: readonly FlowTaskRow[], isFollowUpForPerson = false): ExecutionAttention {
  const agentTasks = tasks.filter((task) => task.assignee !== HUMAN);
  const waitingFor = isOver(agentTasks) ? [] : waitingForOf(tasks, agentTasks, isFollowUpForPerson);
  const attention = {
    runInProgress: agentTasks.some(hasActiveRun),
    startable: agentTasks.some(isStartable),
    waitingForItemId: waitingFor[0]?.id ?? null,
    waitingFor,
    heldReasons: [...new Set(agentTasks.filter(isHeld).flatMap(taskHeldReasons))],
  };

  const isStarting = agentTasks.some(isStartingTask);

  return { ...attention, isStalled: !isStarting && isStalled(agentTasks, attention), ...(isStarting ? { isStarting } : {}) };
}

// Running means an agent run is active (KI-013): a task marked in progress whose run ended, or that has none, is not running.
function hasActiveRun(task: FlowTaskRow): boolean {
  return task.status === "in-progress" && task.runActive !== false;
}

// A task an agent claimed a moment ago has no active run yet: not running, but not stuck either.
function isStartingTask(task: FlowTaskRow): boolean {
  return task.status === "in-progress" && task.runActive === false && task.isStarting === true;
}

// Every task an agent had was cancelled, dismissed or deleted by a person: nothing is left for anyone to wait for, so its open
// questions don't make the execution "wait for you".
function isOver(agentTasks: readonly FlowTaskRow[]): boolean {
  return agentTasks.length > 0 && agentTasks.every((task) => PERSON_ENDED.includes(task.status));
}

const PERSON_ENDED: readonly string[] = ["cancelled", "dismissed", "deleted"];

function isStalled(agentTasks: readonly FlowTaskRow[], attention: Omit<ExecutionAttention, "isStalled">): boolean {
  const hasOpenWork = agentTasks.some((task) => task.status === "open" || task.status === "in-progress");
  const hasOpenHold = agentTasks.some((task) => task.status === "open" && taskHeldReasons(task).length > 0);

  return hasOpenWork && !attention.runInProgress && !attention.startable && attention.waitingForItemId === null && !hasOpenHold;
}

// An open task the dispatcher holds, or a task the agent runner marked blocked (its reason is in held_by).
function isHeld(task: FlowTaskRow): boolean {
  return task.status === "open" || task.status === "blocked";
}

// Only what an agent task waits for counts: an open question of the execution that holds no task (one marked not blocking, a
// time question) is no reason to wait. A hand-off the Coordinator decides is the Coordinator's to answer, so the person isn't waited for.
function personItemsWaitedOn(agentTasks: readonly FlowTaskRow[]): PersonItem[] {
  const items = agentTasks.flatMap((task) => task.waitsOnPeople ?? []).filter((item) => !isCoordinatorHandOff(item));

  return items.filter((item, index) => items.findIndex((other) => other.id === item.id) === index);
}

// While an agent task is open, only what the agent tasks wait for. Once none is, the engine keeps the execution running for the person's
// items it created that are still open, unless an auto orchestrated flow leaves them to the person (its IsFollowUpForPerson).
function waitingForOf(tasks: readonly FlowTaskRow[], agentTasks: readonly FlowTaskRow[], isFollowUpForPerson: boolean): PersonItem[] {
  if (agentTasks.some(isOpenTask)) {
    return personItemsWaitedOn(agentTasks);
  }

  return isFollowUpForPerson ? [] : openPersonItemsOf(tasks);
}

function isOpenTask(task: FlowTaskRow): boolean {
  return OPEN.includes(task.status);
}

const OPEN: readonly string[] = ["open", "in-progress", "blocked", "draft"];

// A fact proposal is vault upkeep: it needs the person's answer (factsToConfirm) but is never what the execution waits for; nor is a hand-off the Coordinator decides.
function openPersonItemsOf(tasks: readonly FlowTaskRow[]): PersonItem[] {
  return openPersonRowsOf(tasks).filter((person) => !isFactProposal(person) && !isCoordinatorHandOff(person));
}

/** The open fact proposals of the execution, oldest id first: they show beside what it waits for and hold nothing. */
export function openFactProposalsOf(tasks: readonly FlowTaskRow[]): PersonItem[] {
  return openPersonRowsOf(tasks).filter(isFactProposal);
}

function openPersonRowsOf(tasks: readonly FlowTaskRow[]): PersonItem[] {
  return tasks.filter((task) => task.assignee === HUMAN && isOpenTask(task)).flatMap((task) => (task.person ? [task.person] : [])).sort(byId);
}

function byId(a: PersonItem, b: PersonItem): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Whether the engine leaves a person's open items out of what keeps an execution running: an orchestrated flow with approval auto. */
export function holdsPersonItemsAsFollowUp(definition: Pick<FlowDefinition, "kind" | "approval">): boolean {
  return flowKindOf(definition) === "orchestrated" && flowApprovalOf(definition) === "auto";
}

function isStartable(task: FlowTaskRow): boolean {
  return task.status === "open" && (task.heldBy ?? []).length === 0 && (task.openDependencies ?? []).length === 0;
}

/** The dispatcher's own reasons for holding the task, and the open items it depends on when it has no reason recorded (the dispatcher holds it without saying). */
export function taskHeldReasons(task: Pick<FlowTaskRow, "status" | "heldBy" | "openDependencies">): string[] {
  const reasons = (task.heldBy ?? []).filter((reason) => !reason.startsWith(WAITING_FOR_YOU));
  const dependencies = task.openDependencies ?? [];

  if (reasons.length === 0 && dependencies.length > 0 && (task.heldBy ?? []).length === 0) {
    return [`Waiting for ${dependencies.join(", ")}`];
  }

  return reasons.length === 0 && task.status === "blocked" ? [BLOCKED] : reasons;
}
