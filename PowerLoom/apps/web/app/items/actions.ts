"use server";

import { attachTaskFilesFromForm, closeItemAction, closeItemFromForm, deleteItemAction, editTaskFromForm, formAdoId, rerunTaskAction, saveAgentBudgetFromForm, saveAgentOptionFromForm, saveTaskNotesFromForm, setTaskPriorityFromForm, stopTaskAction, submitFindingFromForm } from "@powerloom/core";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { afterItemChange } from "@/lib/afterItemChange";
import { runWebAction, webActionContext } from "@/lib/actionContext";
import type { ActionResult } from "@/models/ActionResult";

// Answer / dismiss a question or finding, finish / cancel a human task. Attached files (several, chosen, pasted or dropped)
// are stored first, and only if the item can be closed (PowerLoom's dry run).
export async function closeItem(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const closed = await closeItemFromForm(webActionContext(), form);

  revalidateItemPages(formAdoId(form));

  return closed;
}

// "Submit to vault": PowerLoom adds the record to the project's register and closes the finding.
export async function submitFindingAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const submitted = await submitFindingFromForm(webActionContext(), form);

  if (submitted.ok) {
    await afterItemChange(formAdoId(form));
  }

  return submitted;
}

// Soft delete: gone from the pages and the Vault, kept so agents don't create it again. Back to the PBI (or Tasks) page after.
export async function deleteItemServerAction(adoId: number | null, itemId: string): Promise<ActionResult> {
  const deleted = await runWebAction(deleteItemAction, { adoId, itemId });

  if (!deleted.ok) {
    return { ok: false, message: deleted.error };
  }

  await afterItemChange(adoId);
  redirect(adoId === null ? "/tasks" : `/pbis/${adoId}`);
}

// Stop on a running run: the runner ends the agent at once; the run keeps what it has and blocks its task.
export async function stopTaskServerAction(adoId: number | null, itemId: string): Promise<ActionResult> {
  const stopped = await runWebAction(stopTaskAction, { itemId });

  if (!stopped.ok) {
    return { ok: false, message: stopped.error };
  }

  revalidateItemPages(adoId);
  revalidatePath("/agents");
  revalidatePath("/agents/runs", "layout");

  return { ok: true, message: "Stopping: a run keeps what it has, and the task waits for Continue." };
}

export async function rerunTaskServerAction(adoId: number | null, itemId: string, startOver: boolean): Promise<ActionResult> {
  const reopened = await runWebAction(rerunTaskAction, { adoId, itemId, startOver });

  if (!reopened.ok) {
    return { ok: false, message: reopened.error };
  }

  revalidateItemPages(adoId);
  revalidatePath("/agents");
  revalidatePath("/agents/runs", "layout");

  const start = startOver ? "re-runs from scratch" : "continues";

  return { ok: true, message: `${itemId} is open again: it ${start} on the agent's next schedule or "Run now".` };
}

// An open or blocked agent task is cancelled through the same close as a human item; no agent takes it again.
export async function cancelTaskAction(adoId: number | null, itemId: string): Promise<ActionResult> {
  const cancelled = await runWebAction(closeItemAction, { adoId, itemId, decision: "cancel" });

  if (!cancelled.ok) {
    return { ok: false, message: cancelled.error };
  }

  revalidateItemPages(adoId);
  revalidatePath("/agents");

  return { ok: true, message: `${itemId} cancelled.` };
}

// "Attach" on a task's page: the files go on the task (and its PBI); a running agent reads them on its next run.
export async function attachTaskFiles(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const attached = await attachTaskFilesFromForm(webActionContext(), form);

  revalidateItemPages(formAdoId(form));

  return attached;
}

// Edit on an agent task's page: its title, description and acceptance criteria, while it isn't running.
export async function editTaskAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const edited = await editTaskFromForm(webActionContext(), form);

  if (edited.ok) {
    revalidateItemPages(formAdoId(form));
    revalidatePath(String(form.get("path") ?? "/tasks"));
  }

  return edited;
}

// The priority select on an agent task's page.
export async function setTaskPriority(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const saved = await setTaskPriorityFromForm(webActionContext(), form);

  if (saved.ok) {
    revalidateItemPages(formAdoId(form));
    revalidatePath(String(form.get("path") ?? "/tasks"));
  }

  return saved;
}

// A test task's own notes (user decision 2026-10-21): the Autotest agent reads them on every run. `loaded` is what the
// page showed, so a save never overwrites notes changed meanwhile.
export async function saveTaskNotes(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const saved = await saveTaskNotesFromForm(webActionContext(), form);

  revalidatePath(String(form.get("path") ?? "/tasks"));

  return saved;
}

// The option a person's task asks for, saved from the task itself: only the agent and option its step names.
export async function saveAgentOption(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const saved = await saveAgentOptionFromForm(webActionContext(), form);

  revalidatePath("/", "layout");

  return saved;
}

// The same for an agent's budgets.
export async function saveAgentBudget(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const saved = await saveAgentBudgetFromForm(webActionContext(), form);

  revalidatePath("/", "layout");

  return saved;
}

// The commands went through PowerLoom; the pages only need to show the change.
function revalidateItemPages(adoId: number | null): void {
  revalidatePath(adoId === null ? "/tasks" : `/pbis/${adoId}`, "layout");
}
