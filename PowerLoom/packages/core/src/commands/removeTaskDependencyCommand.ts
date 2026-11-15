import { z } from "zod";
import type { Command } from "../models/Command";
import type { RemovedTaskDependency } from "../models/RemovedTaskDependency";

// Remove dependency on a task's page: a person takes an item off what an open or blocked task waits for.
export const removeTaskDependencyCommand: Command<{ adoId: number | null; itemId: string; dependencyId: string }, RemovedTaskDependency> = {
  name: "task.removeDependency",
  description: "Take one item off what a task waits for, when the task needn't wait for it (an unrelated open question a hand-off named, or an item nobody will close). A hand-off gate (a review the task waits to approve) and a flow step it follows can't be removed. A person's decision: show the user the task's dependencies (task_get) and remove after their yes. A blocked task left with nothing to wait for opens again and runs on its agent's next schedule or Run now.",
  input: z.object({
    adoId: z.number().int().positive().nullable().describe("The task's PBI, or null for a task without one"),
    itemId: z.string().min(1).describe("The task's id, e.g. RT-39500-002"),
    dependencyId: z.string().min(1).describe("The id of the item to stop waiting for, e.g. Q-39500-001"),
  }),
  async run(context, input) {
    return context.powerloom.removeTaskDependency(input.adoId, input.itemId, input.dependencyId);
  },
};
