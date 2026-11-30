import { z } from "zod";
import type { Action } from "../models/Action";

export const rerunTaskAction: Action<{ adoId: number | null; itemId: string; startOver?: boolean }, { itemId: string }> = {
  name: "task.rerun",
  description: "Continue a finished, cancelled, failed or blocked agent task (the task page's Continue button; the tool is still named task_rerun): open it again; it runs on its agent's next schedule or Run now. Its run continues the last run's conversation when that run didn't succeed and is handed the task's latest result to continue from; with startOver true it is the Re-run button: it begins fresh, with neither. Ask the user whether the run continues the last conversation (Continue) or begins fresh (Re-run).",
  input: z.object({
    adoId: z.number().int().positive().nullable().describe("The task's PBI, or null for a task without one"),
    itemId: z.string().min(1).describe("The task's id, e.g. RT-38519-003"),
    startOver: z.boolean().optional().describe("True to re-run from scratch instead of continuing the last run's conversation"),
  }),
  async run(context, input) {
    const reopened = await context.powerloom.rerunTask(input.adoId, input.itemId, input.startOver ?? false);

    if (!reopened.ok) {
      return reopened;
    }

    return { ok: true, value: { itemId: input.itemId } };
  },
};
