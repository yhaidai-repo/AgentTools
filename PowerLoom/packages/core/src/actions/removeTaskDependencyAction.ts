import { z } from "zod";
import type { Action } from "../models/Action";
import type { RemovedTaskDependency } from "../models/RemovedTaskDependency";

// Remove dependency on a task's page: a person takes an item off what an open or blocked task waits for.
export const removeTaskDependencyAction: Action<{ adoId: number | null; itemId: string; dependencyId: string }, RemovedTaskDependency> = {
  name: "task.removeDependency",
  description: "Take one item off what a task waits for, when the task needn't wait for it (an unrelated open question a hand-off named, or an item nobody will close). It takes the item off every hold it causes for the task, also a 'Waiting for you' hold on an open item for the person on its PBI, which then holds this task no more. A hand-off gate (a review the task waits to approve) and a flow step it follows can't be removed. A person's decision: show the user the task's dependencies and holds (task_get) and remove after their yes. The answer's heldBy is what still holds the task; a blocked task left with no hold opens again, and an open one runs on its agent's next schedule or Run now.",
  input: z.object({
    adoId: z.number().int().positive().nullable().describe("The task's PBI, or null for a task without one"),
    itemId: z.string().min(1).describe("The task's id, e.g. RT-39500-002"),
    dependencyId: z.string().min(1).describe("The id of the item to stop waiting for, e.g. Q-39500-001"),
  }),
  async run(context, input) {
    return context.powerloom.removeTaskDependency(input.adoId, input.itemId, input.dependencyId);
  },
};
