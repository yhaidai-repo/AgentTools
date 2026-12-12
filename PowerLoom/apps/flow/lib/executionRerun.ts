import type { ChoiceGroup, Chosen } from "@powerloom/ui";
import { isWorkerNode } from "@powerloom/core/src/flowPermissions";
import type { FlowDefinition } from "@powerloom/core/src/models/FlowDefinition";
import { flowKindOf } from "@powerloom/core/src/models/FlowKind";
import type { ActionsOffered } from "@/models/ActionsOffered";
import type { PickStep } from "@/models/PickStep";
import type { RerunPlan } from "@/models/RerunPlan";
import type { StepName } from "@/models/StepName";
import { personTaskOf } from "./executionMarkers";
import { stepName, topologicalOrder } from "./stations";
import { isStepDone } from "./stepLooks";
import type { ExecutionView, StepView } from "./views";

// What Continue and Re-run of an execution offer and say (user decisions 2026-11-11, 2026-11-30): Continue reopens the stopped steps of a
// failed, cancelled or running execution, or the steps the person picks of a done one, and keeps what is done; Re-run runs the whole flow
// again as a new execution. Both start paid agent runs at once, and the confirm window says so, naming every step that will run.
// The code keeps the API's names: "rerun" is Continue (flow_rerun) and "startOver" is Re-run (flow_startOver).

export const CONTINUE = "continue";
export const START_OVER = "start-over";
export const PICKED_STEPS = "steps";
export const HOW = "how";

const COST = "These are paid agent runs, and they start at once.";

/** An execution that was re-run is over: its successor carries on, so neither action is offered on it. Continue is offered on a running one only between runs, with a stopped step to pick up. */
export function actionsOffered(view: Pick<ExecutionView, "status" | "startedOverAs"> & ContinueFacts): ActionsOffered {
  const isReplaced = view.startedOverAs !== null;

  return { rerun: !isReplaced && canContinue(view), startOver: !isReplaced, cancel: view.status === "running" };
}

/** What the Continue rule reads of a running execution: its steps and whether an agent run works now (a view, or core's state of the execution). */
interface ContinueFacts {
  steps: readonly Pick<StepView, "status" | "awaitsApproval" | "waitsOnPeople">[];
  attention: Pick<ExecutionView["attention"], "runInProgress">;
}

const NO_STATE: ContinueFacts = { steps: [], attention: { runInProgress: false } };

/** What a grid line offers: Stop while it runs, Resume where actionsOffered offers Continue for a stopped one (a done one's Continue picks steps, on the page). Without the steps of a running one (`state`) Resume is not offered on it. */
export function gridActionsOffered(line: Pick<ExecutionView, "status" | "startedOverAs">, state: ContinueFacts = NO_STATE): Pick<ActionsOffered, "rerun" | "cancel"> {
  const offered = actionsOffered({ ...line, ...state });

  return { rerun: offered.rerun && line.status !== "done", cancel: offered.cancel };
}

function canContinue(view: Pick<ExecutionView, "status"> & ContinueFacts): boolean {
  if (view.status !== "running") {
    return true;
  }

  const isRunWorking = view.attention.runInProgress || view.steps.some((step) => step.status === "in-progress");

  return !isRunWorking && view.steps.some(isContinuable);
}

/** A running execution's step that Continue picks up: blocked (a stopped, aborted or partial run), and not waiting for a person's question, task or approval. */
function isContinuable(step: ContinueFacts["steps"][number]): boolean {
  return step.status === "blocked" && personTaskOf(step) === undefined;
}

/** The person's item a blocked step of a running execution waits for, when that is all that keeps it from continuing; undefined otherwise. */
export function itemBlockingContinueOf(view: Pick<ExecutionView, "status" | "steps">): string | undefined {
  if (view.status !== "running" || view.steps.some(isContinuable)) {
    return undefined;
  }

  return view.steps.filter((step) => step.status === "blocked").map(personTaskOf).find((itemId) => itemId !== undefined);
}

/** The flow's steps in the order it runs them, named as the page's stations are (the agent's label; a name two steps share gets the step's kind). */
export function stepNamesOf(view: ExecutionView, labels: ReadonlyMap<string, string>): (StepName & { step: StepView })[] {
  const steps = new Map(view.steps.map((step) => [step.nodeId, step]));
  const ordered = topologicalOrder(view.definition).flatMap((nodeId) => (steps.has(nodeId) ? [steps.get(nodeId)!] : []));
  const names = ordered.map((step) => stepName(labels, step.agent));

  return ordered.map((step, index) => ({ nodeId: step.nodeId, name: names.filter((name) => name === names[index]).length > 1 ? `${names[index]} (${step.kind})` : names[index], step }));
}

/** The steps after `nodeIds` (their callees, and theirs in turn), in the order the flow runs them, not counting `nodeIds` themselves; none in an orchestrated flow. */
export function followingOf(definition: FlowDefinition, nodeIds: readonly string[], names: readonly StepName[]): StepName[] {
  // An orchestrated flow's edges are what its entry may call: no step follows another.
  if (flowKindOf(definition) === "orchestrated") {
    return [];
  }

  const reached = new Set<string>();
  const queue = [...nodeIds];

  while (queue.length > 0) {
    const from = queue.shift()!;
    const callees = definition.edges.filter((edge) => edge.from === from && !reached.has(edge.to)).map((edge) => edge.to);

    callees.forEach((callee) => reached.add(callee));
    queue.push(...callees);
  }

  return names.filter((step) => reached.has(step.nodeId) && !nodeIds.includes(step.nodeId));
}

// What the backend reopens (TaskRerun): cancelled or dismissed, blocked, or open again after a failed run.
function isStopped(step: StepView): boolean {
  return step.status === "cancelled" || step.status === "dismissed" || step.status === "blocked" || (step.status === "open" && step.hasFailed === true);
}

export function rerunPlanOf(view: ExecutionView, labels: ReadonlyMap<string, string>): RerunPlan {
  const named = stepNamesOf(view, labels);
  const names = named.map(({ nodeId, name }) => ({ nodeId, name }));

  if (view.status === "done") {
    return { kind: "pick", steps: named.filter(({ step }) => step.itemId !== null).map(({ nodeId, name, step }) => pickStepOf({ nodeId, name }, step, followingOf(view.definition, [nodeId], names))) };
  }

  // A worker's deleted task doesn't stop the execution from carrying on (the backend's FlowRerunSteps).
  const deleted = named.find(({ step }) => step.status === "deleted" && !isWorkerNode(view.definition, step.nodeId));

  if (deleted) {
    return { kind: "refused", reason: `${deleted.name} (${deleted.step.itemId}) was deleted, so ${view.id} can't carry on; re-run it instead.` };
  }

  const picks = view.status === "running" ? isContinuable : isStopped;
  const steps = named.filter(({ step }) => picks(step)).map(({ nodeId, name }) => ({ nodeId, name }));

  return { kind: "stopped", steps, following: followingOf(view.definition, steps.map((step) => step.nodeId), names) };
}

function pickStepOf(named: StepName, step: StepView, following: StepName[]): PickStep {
  const isDone = isStepDone(step.status);

  return { ...named, isDone, whyNot: isDone ? null : `Only a done step can be continued; this one is ${step.status}.`, following };
}

function listed(steps: readonly StepName[]): string {
  return steps.map((step) => step.name).join(", ");
}

export function rerunMessage(view: ExecutionView, plan: RerunPlan): string {
  if (plan.kind === "refused") {
    return plan.reason;
  }

  if (plan.kind === "pick") {
    return `Continue steps of ${view.id}: pick the ones to reopen.${pickedFollowers(plan.steps)} ${COST}`;
  }

  if (plan.steps.length === 0) {
    return `Continue ${view.id}? No step is stopped, so it goes on where it was. ${COST}`;
  }

  const following = plan.following.length === 0 ? "" : ` Then ${listed(plan.following)} ${plan.following.length === 1 ? "follows when its predecessor hands" : "follow as their predecessors hand"} off.`;

  return `Continue ${view.id}? It reopens ${listed(plan.steps)}; its done steps stay done.${following} ${COST}`;
}

// A done step that hands off again to a step after it starts that step again, as a new task (the one it had is closed), so the steps
// after each pickable step are named too.
function pickedFollowers(steps: readonly PickStep[]): string {
  const lines = steps.filter((step) => step.isDone && step.following.length > 0).map((step) => `${step.name} → ${listed(step.following)}`);

  return lines.length === 0 ? "" : ` A reopened step that hands off again starts the steps after it again, as new tasks (${lines.join("; ")}).`;
}

export function rerunGroups(plan: RerunPlan): ChoiceGroup[] {
  const how: ChoiceGroup = { name: HOW, legend: "Each reopened step", mode: "one", initial: [CONTINUE], min: 1, options: [{ value: CONTINUE, label: "Continues its last conversation" }, { value: START_OVER, label: "Runs again from scratch" }] };

  if (plan.kind === "refused") {
    return [];
  }

  if (plan.kind === "stopped") {
    return plan.steps.length === 0 ? [] : [how];
  }

  const picked: ChoiceGroup = { name: PICKED_STEPS, legend: "Steps to continue", mode: "many", initial: [], min: 1, options: plan.steps.map((step) => ({ value: step.nodeId, label: step.name, disabled: !step.isDone, title: step.whyNot ?? undefined })) };

  return [picked, how];
}

/** The node ids to send: the picked steps of a done execution; none for the others, which reopen what stopped them. The window's "runs again from scratch" is the API's startOver for each reopened step. */
export function rerunNodeIds(plan: RerunPlan, chosen: Chosen): string[] {
  return plan.kind === "pick" ? chosen[PICKED_STEPS] ?? [] : [];
}

export function isStartOver(chosen: Chosen): boolean {
  return chosen[HOW]?.[0] === START_OVER;
}

// A fixed flow's steps in the order it runs them; an orchestrated flow's entry and whom it may call.
function flowStepsText(view: ExecutionView, labels: ReadonlyMap<string, string>): string {
  const names = stepNamesOf(view, labels).map((step) => step.name);

  if (flowKindOf(view.definition) !== "orchestrated") {
    return names.join(" → ");
  }

  const [entry, ...workers] = names;

  return workers.length === 0 ? entry : `${entry} first, which may call ${workers.join(", ")}`;
}

export function startOverMessage(view: ExecutionView, labels: ReadonlyMap<string, string>): string {
  const steps = flowStepsText(view, labels);
  const cancels = view.status === "running" ? ` ${view.id} is running: it is cancelled first.` : "";
  const copies = view.target.kind === "task" ? " The task is copied for the new execution." : "";

  return `Re-run ${view.id}? A new execution runs the whole flow again for ${view.target.label} (${steps}), with the flow as it is now.${cancels}${copies} ${COST}`;
}
