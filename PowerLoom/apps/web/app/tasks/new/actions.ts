"use server";

import { createTaskAction, filesNotAttachedMessage, formApproval, isScheduleForm, newTaskFromForm, saveScheduleFromForm, submittedTaskValues, uploadsProblem, uploadTaskFiles } from "@powerloom/core";
import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { runWebAction, webActionContext } from "@/lib/actionContext";
import { requireVault } from "@/lib/currentVault";
import { readUploads } from "@/lib/formFields";
import { itemPath } from "@/lib/items";
import type { ActionResult } from "@/models/ActionResult";
import type { TaskActionResult } from "@/models/TaskActionResult";

// One task now, or with a cron a schedule by task type (user decision 2026-10-14). PowerLoom checks the task against its
// type (PBI, repos) either way; a refusal returns what was typed, so the form keeps it.
export async function saveTaskAction(_previous: TaskActionResult | null, form: FormData): Promise<TaskActionResult> {
  let saved: ActionResult;
  try { saved = isScheduleForm(form) ? await saveSchedule(form) : await createTask(form); }
  catch (error) {
    unstable_rethrow(error);
    return { ok: false, message: errorText(error), values: submittedTaskValues(form) };
  }
  return { ...saved, values: submittedTaskValues(form) };
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "The task could not be saved.";
}

// The new task's page opens, with the chosen files attached. A file the backend would refuse creates nothing (checked first);
// one it refuses anyway leaves the task as created: the message says so, so the user attaches it on its page instead.
async function createTask(form: FormData): Promise<ActionResult> {
  const files = await readUploads(form, "file");
  const refused = await uploadsProblem(webActionContext(), files);

  if (refused !== null) {
    return { ok: false, message: refused };
  }

  const created = await runWebAction(createTaskAction, { ...newTaskFromForm(form), vault: await requireVault(), runConfig: { approval: formApproval(form) }, cron: null });

  if (!created.ok || created.value.taskId === null) {
    return { ok: false, message: created.ok ? created.value.message : created.error };
  }

  const taskId = created.value.taskId;
  const attached = await uploadTaskFiles(webActionContext(), taskId, files);

  revalidatePath("/tasks");

  if (!attached.ok) {
    return { ok: false, message: filesNotAttachedMessage(taskId, attached.error) };
  }

  redirect(itemPath({ id: taskId, pbiId: created.value.pbiId }));
}

// A schedule keeps its vault; a new one belongs to the vault selected in the top bar.
async function saveSchedule(form: FormData): Promise<ActionResult> {
  const saved = await saveScheduleFromForm(runWebAction, await requireVault(), form);

  if (!saved.ok) {
    return { ok: false, message: saved.error };
  }

  revalidatePath("/tasks");
  redirect("/tasks");
}
