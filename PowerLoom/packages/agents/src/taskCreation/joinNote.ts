import type { RunModel } from "@powerloom/core";
import type { CreatedTask } from "./models/CreatedTask";
import { USER } from "./taskTargets";

/** The open task of a flow step a call of this kind would join (flowCalls joinedOpenTaskOf), or null. */
export type JoinGuard = (kind: string) => Promise<string | null>;

/** What the tool adds to its answer when the model the agent chose can't apply: the call joins a step's task that is already open, and that task keeps its own model. */
export async function joinNote(task: CreatedTask, guard: JoinGuard | undefined): Promise<string | null> {
  if (!guard || !task.runModel || task.assignee === USER) {
    return null;
  }

  const open = await guard(task.assignee);

  return open ? `${open} is already open for that step, so this joins it and it keeps its own model, not ${task.runModel.model}.` : null;
}

/** The same for a call already told that it joins `joined`, which may be the task an earlier call of this run makes (`new:<n>`). */
export function droppedModelNote(joined: string, chosen: RunModel): string {
  return `Your model choice (${chosen.model}) is not applied: ${joined} keeps its own model.`;
}
