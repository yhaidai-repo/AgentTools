import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import { USER } from "../taskCreation/taskTargets";
import type { HandOver } from "./models/HandOver";

const NEW_TASK = /^new:(\d+)$/;

/** Why a hand_off the run is about to note can't take its build, or null. `earlier` are the tasks the run noted before it. */
export function handOverRefusal(handOver: HandOver, task: CreatedTask, earlier: readonly CreatedTask[]): string | null {
  return refusedStepProblem(handOver, task) ?? repeatedStepProblem(handOver, task) ?? personProblem(handOver, task, earlier);
}

function refusedStepProblem(handOver: HandOver, task: CreatedTask): string | null {
  return handOver.refusedSteps.includes(task.assignee)
    ? `this run hands nothing to ${task.assignee}: outside a flow it needs approval auto and an enabled agent that takes ${task.assignee} tasks with Read unpushed branches or Read PC checkouts; hand the branch to a person`
    : null;
}

function repeatedStepProblem(handOver: HandOver, task: CreatedTask): string | null {
  const earlier = handOver.nextSteps.includes(task.assignee) && task.handoff?.intent === "continue" ? handOver.handedOn.get(task.assignee) : undefined;

  return earlier ? `an earlier run already handed the work to ${task.assignee} (${earlier}): don't create a second one` : null;
}

// A question or a blocker (intent ask) is never the hand-over, so it stays open in every run.
function personProblem(handOver: HandOver, task: CreatedTask, earlier: readonly CreatedTask[]): string | null {
  if (!takesTheBuild(task)) {
    return null;
  }

  if (!handOver.toPerson) {
    const steps = handOver.nextSteps.join(", ");

    return `the run's approval is auto, so the built branch goes to ${steps}, not to a person: hand_off to ${steps} with intent continue (a person is asked only with intent ask)`;
  }

  const kind = handOver.personWaitsFor;

  return kind && !waitsFor(handOver, task, earlier, kind) ? `the person publishes after the ${kind}: hand_off to ${kind} first, then name it in depends_on as new:<n>` : null;
}

function takesTheBuild(task: CreatedTask): boolean {
  return task.assignee === USER && task.kind !== "question" && task.handoff !== null && task.handoff.intent !== "ask";
}

function waitsFor(handOver: HandOver, task: CreatedTask, earlier: readonly CreatedTask[], kind: string): boolean {
  return task.dependsOn.some((reference) => reference === handOver.handedOn.get(kind) || earlier[Number(NEW_TASK.exec(reference)?.[1]) - 1]?.assignee === kind);
}
