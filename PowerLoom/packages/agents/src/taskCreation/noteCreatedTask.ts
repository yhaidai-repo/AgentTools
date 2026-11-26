import type { DuplicateGuard } from "../DuplicateGuard";
import { droppedModelNote } from "./joinNote";
import type { CreatedTask } from "./models/CreatedTask";
import type { NodeTaskSlot } from "./models/NodeTaskSlot";
import { USER, targetOf } from "./taskTargets";

type ToolText = { text: string; isError?: boolean };

// Notes a checked task for the run's commit, unless it has problems or repeats one already on the PBI; create_task and
// hand_off share the run's list, so `new:<n>` counts both. A call that joins the one open task of a flow's node (`slot`) is noted
// too, so `new:<n>` names that task, and is told what of it is kept. `note` is added to the answer of a call that makes its own task.
export function noteCreatedTask(task: CreatedTask, problems: string[], tasks: CreatedTask[], guard: DuplicateGuard, slot: NodeTaskSlot | null = null, note: string | null = null): ToolText {
  if (problems.length > 0) {
    return { text: `Not created, fix and retry: ${problems.join("; ")}.`, isError: true };
  }

  const duplicate = guard.check(guardKindOf(task), task.goal);

  if (duplicate) {
    return { text: duplicate, isError: true };
  }

  const joined = joinedTaskOf(task, slot, tasks);

  tasks.push(task);
  guard.remember(guardKindOf(task), `new:${tasks.length}`, task.goal);

  return { text: joined === null ? createdText(task, tasks.length, note) : joinedText(task, tasks.length, joined) };
}

// The node's open task, or the one an earlier call of this run makes for the node (a node takes one task type).
function joinedTaskOf(task: CreatedTask, slot: NodeTaskSlot | null, noted: readonly CreatedTask[]): string | null {
  if (!slot) {
    return null;
  }

  if (slot.openTaskId !== null) {
    return slot.openTaskId;
  }

  const first = noted.findIndex((earlier) => earlier.assignee === task.assignee);

  return first < 0 ? null : `new:${first + 1}`;
}

function createdText(task: CreatedTask, position: number, note: string | null): string {
  const noted = `Noted as new:${position} for ${task.assignee}; it is created when your run succeeds.`;

  return note ? `${noted} ${note}` : noted;
}

function joinedText(task: CreatedTask, position: number, joined: string): string {
  const opening = `No second task: ${task.assignee} has one open task in this flow, ${joined}, and this call joins it if it is still open when your run succeeds (new:${position} then names ${joined}).`;
  const kept = task.handoff ? joinedHandOffText(task, joined) : droppedTaskText(task, joined);

  return [opening, kept, ...(task.runModel ? [droppedModelNote(joined, task.runModel)] : [])].join(" ");
}

function joinedHandOffText(task: CreatedTask, joined: string): string {
  const waits = task.dependsOn.length > 0 ? ` ${joined} also waits for ${task.dependsOn.join(", ")}.` : "";

  return `Only your package is added, as a hand-off to ${joined} that a run of it reads when it starts (a run already going doesn't see it); the title, goal, done_when and the rest of this call are dropped.${waits}`;
}

function droppedTaskText(task: CreatedTask, joined: string): string {
  const kept = task.dependsOn.length > 0 ? `Only depends_on is added: ${joined} also waits for ${task.dependsOn.join(", ")}. The rest of your message is dropped` : "Your message is dropped: nothing of this call is added";

  return `${kept}, its title, goal and done_when among it. To pass something on to that task, use hand_off, whose package is added.`;
}

function guardKindOf(task: CreatedTask): string {
  if (task.assignee === USER) {
    return task.kind === "question" ? "question" : "human";
  }

  return targetOf(task.assignee)!.kind;
}
