"use server";

import { rerunTaskAction, stopTaskAction } from "@powerloom/core";
import type { ActionResult } from "@powerloom/ui";
import { rerunSelectedRuns } from "@powerloom/ui/server";
import { revalidatePath } from "next/cache";
import { runFlowAction } from "@/lib/actionContext";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";

export async function rerunSelected(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const vault = await currentVault();

  if (!vault) {
    return { ok: false, message: "Choose a vault first." };
  }

  const result = await rerunSelectedRuns(getDb(), form, vault, (adoId, itemId) => runFlowAction(rerunTaskAction, { adoId, itemId }));

  revalidatePath("/", "layout");

  return result;
}

// Continue on a run's task: Continue picks up the last run's conversation when it didn't succeed, Re-run (startOver) begins afresh.
export async function rerunTaskServerAction(adoId: number | null, itemId: string, startOver: boolean): Promise<ActionResult> {
  const reopened = await runFlowAction(rerunTaskAction, { adoId, itemId, startOver });

  if (!reopened.ok) {
    return { ok: false, message: reopened.error };
  }

  revalidatePath("/", "layout");

  const start = startOver ? "re-runs from scratch" : "continues";

  return { ok: true, message: `${itemId} is open again: it ${start} on the agent's next schedule or "Run now".` };
}

// Stop on a running run: the runner ends the agent at once; the run keeps what it has and blocks its task.
export async function stopTaskServerAction(_adoId: number | null, itemId: string): Promise<ActionResult> {
  const stopped = await runFlowAction(stopTaskAction, { itemId });

  if (!stopped.ok) {
    return { ok: false, message: stopped.error };
  }

  revalidatePath("/", "layout");

  return { ok: true, message: "Stopping: a run keeps what it has, and the task waits for Continue." };
}
