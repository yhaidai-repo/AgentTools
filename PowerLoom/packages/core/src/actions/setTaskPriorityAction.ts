import { z } from "zod";
import type { Action } from "../models/Action";
import { mapOutcome } from "./mapOutcome";
import { taskPriority } from "./taskPriority";

interface SetTaskPriorityInput {
  itemId: string;
  priority: number | null;
}

// The priority select on an agent task's page (user decision 2026-11-27): it orders the dispatch.
export const setTaskPriorityAction: Action<SetTaskPriorityInput, SetTaskPriorityInput> = {
  name: "task.setPriority",
  description: "Set or clear an agent task's priority, 1 (highest) to 5, while it is still to do: agents start tasks with a priority before tasks without one. A task a person started still goes first. Ask the user for the priority; never invent it.",
  input: z.object({
    itemId: z.string().trim().min(1).describe("The task's id, e.g. RT-38519-003"),
    priority: taskPriority.nullable().describe("1 (highest) to 5, or null for none"),
  }),
  async run(context, input) {
    return mapOutcome(await context.powerloom.setTaskPriority(input.itemId, input.priority), (itemId) => ({ itemId, priority: input.priority }));
  },
};
