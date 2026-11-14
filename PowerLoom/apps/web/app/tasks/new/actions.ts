"use server";

import { createTaskCommand, filesNotAttachedMessage, formApproval, newTaskFromForm, saveScheduleCommand, submittedTaskValues, uploadsProblem, uploadTaskFiles } from "@powerloom/core";
import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { runWebCommand, webCommandContext } from "@/lib/commandContext";
import { requireVault } from "@/lib/currentVault";
import { formText, readUploads } from "@/lib/formFields";
import { itemPath } from "@/lib/items";
import type { ActionResult } from "@/models/ActionResult";
import type { TaskActionResult } from "@/models/TaskActionResult";

// One task now, or with a cron a schedule by task type (user decision 2026-10-14). PowerLoom checks the task against its
// type (PBI, repos) either way; a refusal returns what was typed, so the form keeps it.
export async function saveTaskAction(_previous: TaskActionResult | null, form: FormData): Promise<TaskActionResult> {
  const scheduled = formText(form, "scheduleId") !== null || formText(form, "cron") !== null;
  let saved: ActionResult;
  try { saved = scheduled ? await saveSchedule(form) : await createTask(form); }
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
  const refused = await uploadsProblem(webCommandContext(), files);

  if (refused !== null) {
    return { ok: false, message: refused };
  }

  const created = await runWebCommand(createTaskCommand, { ...newTaskFromForm(form), vault: await requireVault(), runConfig: { approval: formApproval(form) }, cron: null });

  if (!created.ok || created.value.taskId === null) {
    return { ok: false, message: created.ok ? created.value.message : created.error };
  }

  const taskId = created.value.taskId;
  const attached = await uploadTaskFiles(webCommandContext(), taskId, files);

  revalidatePath("/tasks");

  if (!attached.ok) {
    return { ok: false, message: filesNotAttachedMessage(taskId, attached.error) };
  }

  redirect(itemPath({ id: taskId, pbiId: created.value.pbiId }));
}

// A schedule keeps its vault; a new one belongs to the vault selected in the top bar.
async function saveSchedule(form: FormData): Promise<ActionResult> {
  const id = formText(form, "scheduleId") === null ? null : Number(formText(form, "scheduleId"));
  const task = newTaskFromForm(form);
  const saved = await runWebCommand(saveScheduleCommand, { id, vault: await requireVault(), name: task.title, cron: formText(form, "cron") ?? "", enabled: form.get("enabled") === "on", type: task.type, description: task.description, pbi: task.pbi, repos: task.repos, demonstration: task.demonstration });

  if (!saved.ok) {
    return { ok: false, message: saved.error };
  }

  revalidatePath("/tasks");
  redirect("/tasks");
}
