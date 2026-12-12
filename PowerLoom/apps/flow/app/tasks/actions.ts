"use server";

import { attachTaskFilesFromForm, closeItemAction, closeItemFromForm, deleteItemAction, editTaskFromForm, removeTaskDependencyAction, saveAgentBudgetFromForm, saveAgentOptionFromForm, saveTaskNotesFromForm, setTaskPriorityFromForm, submitFindingFromForm } from "@powerloom/core";
import type { ActionResult } from "@powerloom/ui";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { flowActionContext, runFlowAction } from "@/lib/actionContext";

// Flow's actions on tasks: the same commands as the web app's, through Flow's command context. Every page is drawn from
// the database, so a change only needs the pages to render again.

// Answer / dismiss a question or finding, finish / cancel a human task, with the files attached.
export async function closeItem(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changed(await closeItemFromForm(flowActionContext(), form));
}

// "Submit to vault": PowerLoom adds the record to the project's register and closes the finding.
export async function submitFindingAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changed(await submitFindingFromForm(flowActionContext(), form));
}

// Edit on an agent task's page: its title and description, while it isn't running.
export async function editTaskAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changed(await editTaskFromForm(flowActionContext(), form));
}

// The priority select on an agent task's page.
export async function setTaskPriority(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changed(await setTaskPriorityFromForm(flowActionContext(), form));
}

// A test task's own notes; the save is refused when the notes changed since the page showed them.
export async function saveTaskNotes(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changed(await saveTaskNotesFromForm(flowActionContext(), form));
}

// "Attach" on a task's page: the files go on the task; a running agent reads them on its next run.
export async function attachTaskFiles(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changed(await attachTaskFilesFromForm(flowActionContext(), form));
}

// An open or blocked agent task is cancelled through the same close as a human item; no agent takes it again.
export async function cancelTaskAction(adoId: number | null, itemId: string): Promise<ActionResult> {
  const cancelled = await runFlowAction(closeItemAction, { adoId, itemId, decision: "cancel" });

  return changed(cancelled.ok ? { ok: true, message: `${itemId} cancelled.` } : { ok: false, message: cancelled.error });
}

// Soft delete: gone from the pages and the Vault, kept so agents don't create it again. Back to the Tasks list after.
export async function deleteItemServerAction(adoId: number | null, itemId: string): Promise<ActionResult> {
  const deleted = await runFlowAction(deleteItemAction, { adoId, itemId });

  if (!deleted.ok) {
    return { ok: false, message: deleted.error };
  }

  revalidatePath("/", "layout");
  redirect("/tasks");
}

// A person takes one item off what a task waits for (a deadlock's way out on the grid): the task goes on without it.
export async function removeDependencyAction(adoId: number | null, itemId: string, dependencyId: string): Promise<ActionResult> {
  const removed = await runFlowAction(removeTaskDependencyAction, { adoId, itemId, dependencyId });

  return changed(removed.ok ? { ok: true, message: `${itemId} no longer waits for ${dependencyId}.` } : { ok: false, message: removed.error });
}

// The soft delete of deleteItemServerAction, staying on the page the person is on.
export async function deleteItemInPlaceAction(adoId: number | null, itemId: string): Promise<ActionResult> {
  const deleted = await runFlowAction(deleteItemAction, { adoId, itemId });

  return changed(deleted.ok ? { ok: true, message: `${itemId} deleted.` } : { ok: false, message: deleted.error });
}

// The option a person's task asks for, saved from the task itself: only the agent and option its step names.
export async function saveAgentOption(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changed(await saveAgentOptionFromForm(flowActionContext(), form));
}

// The same for an agent's budgets.
export async function saveAgentBudget(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return changed(await saveAgentBudgetFromForm(flowActionContext(), form));
}

function changed(result: ActionResult): ActionResult {
  revalidatePath("/", "layout");

  return result;
}
