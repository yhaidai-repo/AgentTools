import { z } from "zod";
import type { Command } from "../models/Command";
import type { TaskEdit } from "../models/TaskEdit";
import { mapOutcome } from "./mapOutcome";

// The most any task takes (an implementation or a fix task, which lists every open comment of a review); the API answers for the task's own limit.
const IMPLEMENT_TEXT_MAX = 20000;

// Edit on an agent task's page (user decision 2026-10-26): its text, whenever it isn't running.
export const editTaskCommand: Command<TaskEdit, { itemId: string }> = {
  name: "task.edit",
  description: "Change an agent task's title and description (both, as the New task form takes them) while it isn't running: open, blocked or done. It doesn't run the task again; task_rerun does. Read it with task_get first, show the user the new text and save after their yes.",
  input: z.object({
    adoId: z.number().int().positive().nullable().describe("The task's PBI, or null for a task without one"),
    itemId: z.string().trim().min(1).describe("The task's id, e.g. RT-38519-003"),
    title: z.string().trim().min(1).max(120).describe("The task's new title"),
    description: z.string().trim().min(1).max(IMPLEMENT_TEXT_MAX).describe("The task's new text: up to 4,000 characters, up to 20,000 for an implementation or a fix task"),
  }),
  async run(context, input) {
    return mapOutcome(await context.powerloom.editTask(input), (itemId) => ({ itemId }));
  },
};
