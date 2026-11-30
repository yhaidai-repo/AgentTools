import { z } from "zod";
import type { Action } from "../models/Action";

export const stopTaskAction: Action<{ itemId: string }, { itemId: string }> = {
  name: "task.stop",
  description: "Stop an agent task's run that is in progress, as the run page's Stop does: the agent ends at once, the run keeps its result (or its last words as a partial result) and the task is blocked until it is continued (task_rerun continues from what the run kept). It also frees a task in progress that the runner doesn't run (a start still waiting for the runner is cancelled, or no run is active): the task is blocked with that reason. Confirm with the user first.",
  input: z.object({ itemId: z.string().min(1).describe("The id of the task that is in progress, e.g. RT-38519-003") }),
  async run(context, input) {
    const stopped = await context.powerloom.stopTask(input.itemId);

    return stopped.ok ? { ok: true, value: { itemId: input.itemId } } : stopped;
  },
};
