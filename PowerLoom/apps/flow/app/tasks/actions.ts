"use server";

import { actOnSelectedTasksFromForm, attachTaskFilesFromForm, closeItemCommand, closeItemFromForm, deleteItemCommand, editTaskFromForm, saveTaskNotesFromForm, submitFindingFromForm } from "@powerloom/core";
import type { ActionResult } from "@powerloom/ui";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { flowCommandContext, runFlowCommand } from "@/lib/commandContext";

// Flow's actions on tasks: the same commands as the web app's, through Flow's command context. Every page is drawn from
// the database, so a change only needs the pages to render again.

// The Tasks list's selection bar: Cancel, Re-run and Start over for the ticked tasks.
export async function actOnSelected(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changed(await actOnSelectedTasksFromForm(flowCommandContext(), form));
}

// Answer / dismiss a question or finding, finish / cancel a human task, with the files attached.
export async function closeItem(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changed(await closeItemFromForm(flowCommandContext(), form));
}

// "Submit to vault": PowerLoom adds the record to the project's register and closes the finding.
export async function submitFindingAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changed(await submitFindingFromForm(flowCommandContext(), form));
}

// Edit on an agent task's page: its title, description and acceptance criteria, while it isn't running.
export async function editTaskAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changed(await editTaskFromForm(flowCommandContext(), form));
}

// A test task's own notes; the save is refused when the notes changed since the page showed them.
export async function saveTaskNotes(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changed(await saveTaskNotesFromForm(flowCommandContext(), form));
}

// "Attach" on a task's page: the files go on the task; a running agent reads them on its next run.
export async function attachTaskFiles(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changed(await attachTaskFilesFromForm(flowCommandContext(), form));
}

// An open or blocked agent task is cancelled through the same close as a human item; no agent takes it again.
export async function cancelTaskAction(adoId: number | null, itemId: string): Promise<ActionResult> {
  const cancelled = await runFlowCommand(closeItemCommand, { adoId, itemId, decision: "cancel" });

  return changed(cancelled.ok ? { ok: true, message: `${itemId} cancelled.` } : { ok: false, message: cancelled.error });
}

// Soft delete: gone from the pages and the Vault, kept so agents don't create it again. Back to the Tasks list after.
export async function deleteItemAction(adoId: number | null, itemId: string): Promise<ActionResult> {
  const deleted = await runFlowCommand(deleteItemCommand, { adoId, itemId });

  if (!deleted.ok) {
    return { ok: false, message: deleted.error };
  }

  revalidatePath("/", "layout");
  redirect("/tasks");
}

function changed(result: ActionResult): ActionResult {
  revalidatePath("/", "layout");

  return result;
}
