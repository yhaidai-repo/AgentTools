"use server";

import { rerunTaskCommand, stopTaskCommand } from "@powerloom/core";
import { localItem } from "@powerloom/db";
import type { ActionResult } from "@powerloom/ui";
import { inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { runFlowCommand } from "@/lib/commandContext";
import { getDb } from "@/lib/db";

// "Re-run selected" on the Runs page: each selected run's task reopens once (several runs can share a task); the
// dispatcher starts them on their agents' next schedule or "Run now".
export async function rerunSelected(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const ids = [...new Set(form.getAll("taskId").map(String))];

  if (ids.length === 0) {
    return { ok: false, message: "Select at least one run." };
  }

  const tasks = await getDb().select({ id: localItem.id, pbiId: localItem.pbiId }).from(localItem).where(inArray(localItem.id, ids));
  const outcomes = await Promise.all(tasks.map((task) => runFlowCommand(rerunTaskCommand, { adoId: task.pbiId, itemId: task.id })));
  const reopened = outcomes.filter((outcome) => outcome.ok).length;
  const problems = outcomes.flatMap((outcome) => (outcome.ok ? [] : [outcome.error]));
  revalidatePath("/", "layout");

  const summary = `${reopened} task(s) open again: they run on their agents' next schedule or "Run now".`;

  return problems.length > 0 ? { ok: false, message: `${summary} Not reopened: ${problems.join(" ")}` } : { ok: true, message: summary };
}

// Re-run on a run's task: Re-run continues the last run's conversation when it didn't succeed, Start over begins afresh.
export async function rerunTaskAction(adoId: number | null, itemId: string, startOver: boolean): Promise<ActionResult> {
  const reopened = await runFlowCommand(rerunTaskCommand, { adoId, itemId, startOver });

  if (!reopened.ok) {
    return { ok: false, message: reopened.error };
  }

  revalidatePath("/", "layout");

  const start = startOver ? "starts over" : "runs";

  return { ok: true, message: `${itemId} is open again: it ${start} on the agent's next schedule or "Run now".` };
}

// Stop on a running run: the runner ends the agent at once; the run keeps what it has and blocks its task.
export async function stopTaskAction(_adoId: number | null, itemId: string): Promise<ActionResult> {
  const stopped = await runFlowCommand(stopTaskCommand, { itemId });

  if (!stopped.ok) {
    return { ok: false, message: stopped.error };
  }

  revalidatePath("/", "layout");

  return { ok: true, message: "Stopping: the run keeps what it has, and the task waits for Re-run." };
}
