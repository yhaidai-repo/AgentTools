"use server";

import { attachTaskFilesFromForm, closeItemCommand, closeItemFromForm, deleteItemCommand, editTaskFromForm, formAdoId, rerunTaskCommand, saveTaskNotesFromForm, stopTaskCommand, submitFindingFromForm } from "@powerloom/core";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { afterItemChange } from "@/lib/afterItemChange";
import { runWebCommand, webCommandContext } from "@/lib/commandContext";
import type { ActionResult } from "@/models/ActionResult";

// Answer / dismiss a question or finding, finish / cancel a human task. Attached files (several, chosen, pasted or dropped)
// are stored first, and only if the item can be closed (PowerLoom's dry run).
export async function closeItem(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const closed = await closeItemFromForm(webCommandContext(), form);

  revalidateItemPages(formAdoId(form));

  return closed;
}

// "Submit to vault": PowerLoom adds the record to the project's register and closes the finding.
export async function submitFindingAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const submitted = await submitFindingFromForm(webCommandContext(), form);

  if (submitted.ok) {
    await afterItemChange(formAdoId(form));
  }

  return submitted;
}

// Soft delete: gone from the pages and the Vault, kept so agents don't create it again. Back to the PBI (or Tasks) page after.
export async function deleteItemAction(adoId: number | null, itemId: string): Promise<ActionResult> {
  const deleted = await runWebCommand(deleteItemCommand, { adoId, itemId });

  if (!deleted.ok) {
    return { ok: false, message: deleted.error };
  }

  await afterItemChange(adoId);
  redirect(adoId === null ? "/tasks" : `/pbis/${adoId}`);
}

// Stop on a running run: the runner ends the agent at once; the run keeps what it has and blocks its task.
export async function stopTaskAction(adoId: number | null, itemId: string): Promise<ActionResult> {
  const stopped = await runWebCommand(stopTaskCommand, { itemId });

  if (!stopped.ok) {
    return { ok: false, message: stopped.error };
  }

  revalidateItemPages(adoId);
  revalidatePath("/agents");
  revalidatePath("/agents/runs", "layout");

  return { ok: true, message: "Stopping: the run keeps what it has, and the task waits for Re-run." };
}

export async function rerunTaskAction(adoId: number | null, itemId: string, startOver: boolean): Promise<ActionResult> {
  const reopened = await runWebCommand(rerunTaskCommand, { adoId, itemId, startOver });

  if (!reopened.ok) {
    return { ok: false, message: reopened.error };
  }

  revalidateItemPages(adoId);
  revalidatePath("/agents");
  revalidatePath("/agents/runs", "layout");

  const start = startOver ? "starts over" : "runs";

  return { ok: true, message: `${itemId} is open again: it ${start} on the agent's next schedule or "Run now".` };
}

// An open or blocked agent task is cancelled through the same close as a human item; no agent takes it again.
export async function cancelTaskAction(adoId: number | null, itemId: string): Promise<ActionResult> {
  const cancelled = await runWebCommand(closeItemCommand, { adoId, itemId, decision: "cancel" });

  if (!cancelled.ok) {
    return { ok: false, message: cancelled.error };
  }

  revalidateItemPages(adoId);
  revalidatePath("/agents");

  return { ok: true, message: `${itemId} cancelled.` };
}

// "Attach" on a task's page: the files go on the task (and its PBI); a running agent reads them on its next run.
export async function attachTaskFiles(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const attached = await attachTaskFilesFromForm(webCommandContext(), form);

  revalidateItemPages(formAdoId(form));

  return attached;
}

// Edit on an agent task's page: its title, description and acceptance criteria, while it isn't running.
export async function editTaskAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const edited = await editTaskFromForm(webCommandContext(), form);

  if (edited.ok) {
    revalidateItemPages(formAdoId(form));
    revalidatePath(String(form.get("path") ?? "/tasks"));
  }

  return edited;
}

// A test task's own notes (user decision 2026-10-21): the Autotest agent reads them on every run. `loaded` is what the
// page showed, so a save never overwrites notes changed meanwhile.
export async function saveTaskNotes(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const saved = await saveTaskNotesFromForm(webCommandContext(), form);

  revalidatePath(String(form.get("path") ?? "/tasks"));

  return saved;
}

// The commands went through PowerLoom; the pages only need to show the change.
function revalidateItemPages(adoId: number | null): void {
  revalidatePath(adoId === null ? "/tasks" : `/pbis/${adoId}`, "layout");
}
