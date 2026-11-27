"use server";

import { rerunTaskAction, stopTaskAction } from "@powerloom/core";
import type { ActionResult } from "@powerloom/ui";
import { rerunSelectedRuns } from "@powerloom/ui/server";
import { revalidatePath } from "next/cache";
import { runFlowAction } from "@/lib/actionContext";
import { getDb } from "@/lib/db";

export async function rerunSelected(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const result = await rerunSelectedRuns(getDb(), form, (adoId, itemId) => runFlowAction(rerunTaskAction, { adoId, itemId }));

  revalidatePath("/", "layout");

  return result;
}

// Re-run on a run's task: Re-run continues the last run's conversation when it didn't succeed, Start over begins afresh.
export async function rerunTaskServerAction(adoId: number | null, itemId: string, startOver: boolean): Promise<ActionResult> {
  const reopened = await runFlowAction(rerunTaskAction, { adoId, itemId, startOver });

  if (!reopened.ok) {
    return { ok: false, message: reopened.error };
  }

  revalidatePath("/", "layout");

  const start = startOver ? "starts over" : "runs";

  return { ok: true, message: `${itemId} is open again: it ${start} on the agent's next schedule or "Run now".` };
}

// Stop on a running run: the runner ends the agent at once; the run keeps what it has and blocks its task.
export async function stopTaskServerAction(_adoId: number | null, itemId: string): Promise<ActionResult> {
  const stopped = await runFlowAction(stopTaskAction, { itemId });

  if (!stopped.ok) {
    return { ok: false, message: stopped.error };
  }

  revalidatePath("/", "layout");

  return { ok: true, message: "Stopping: the run keeps what it has, and the task waits for Re-run." };
}
