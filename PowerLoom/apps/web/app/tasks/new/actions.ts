"use server";

import { createTaskCommand, parseStartCookies, saveScheduleCommand, DEMONSTRATION_TASK_TYPE, type Outcome } from "@powerloom/core";
import type { UploadedFile } from "@powerloom/attachments";
import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { runWebCommand, uploadTaskFiles } from "@/lib/commandContext";
import { requireVault } from "@/lib/currentVault";
import { formText, readUploads } from "@/lib/formFields";
import { itemPath } from "@/lib/items";
import type { ActionResult } from "@/models/ActionResult";
import type { TaskActionResult } from "@/models/TaskActionResult";
import type { TaskFormValues } from "@/models/TaskFormValues";

// One task now, or with a cron a schedule by task type (user decision 2026-10-14). PowerLoom checks the task against its
// type (PBI, repos) either way; a refusal returns what was typed, so the form keeps it.
export async function saveTaskAction(_previous: TaskActionResult | null, form: FormData): Promise<TaskActionResult> {
  const scheduled = formText(form, "scheduleId") !== null || formText(form, "cron") !== null;
  let saved: ActionResult;
  try { saved = scheduled ? await saveSchedule(form) : await createTask(form); }
  catch (error) {
    unstable_rethrow(error);
    return { ok: false, message: errorText(error), values: submittedValues(form) };
  }
  return { ...saved, values: submittedValues(form) };
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "The task could not be saved.";
}

// The new task's page opens, with the chosen files attached. Files the backend refuses leave the task as created: the
// message says so, so the user attaches them on its page instead of creating it again.
async function createTask(form: FormData): Promise<ActionResult> {
  const files = await readUploads(form, "file");
  const created = await runWebCommand(createTaskCommand, { ...readTask(form), vault: await requireVault(), cron: null });

  if (!created.ok || created.value.taskId === null) {
    return { ok: false, message: created.ok ? created.value.message : created.error };
  }

  const taskId = created.value.taskId;
  const attached = await attachNewTaskFiles(taskId, files);

  revalidatePath("/tasks");

  if (!attached.ok) {
    return { ok: false, message: `${taskId} was created, but its files weren't attached: ${attached.error} Attach them on its page.` };
  }

  redirect(itemPath({ id: taskId, pbiId: created.value.pbiId }));
}

function attachNewTaskFiles(taskId: string, files: UploadedFile[]): Promise<Outcome<string[]>> {
  if (files.length === 0) {
    return Promise.resolve({ ok: true, value: [] });
  }

  return uploadTaskFiles(taskId, files);
}

// A schedule keeps its vault; a new one belongs to the vault selected in the top bar.
async function saveSchedule(form: FormData): Promise<ActionResult> {
  const id = formText(form, "scheduleId") === null ? null : Number(formText(form, "scheduleId"));
  const task = readTask(form);
  const saved = await runWebCommand(saveScheduleCommand, { id, vault: await requireVault(), name: task.title, cron: formText(form, "cron") ?? "", enabled: form.get("enabled") === "on", type: task.type, description: task.description, acceptanceCriteria: task.acceptanceCriteria, pbi: task.pbi, repos: task.repos, demonstration: task.demonstration });

  if (!saved.ok) {
    return { ok: false, message: saved.error };
  }

  revalidatePath("/tasks");
  redirect("/tasks");
}

function readTask(form: FormData) {
  return {
    type: formText(form, "type") ?? "",
    title: formText(form, "title") ?? "",
    description: formText(form, "description") ?? "",
    acceptanceCriteria: formText(form, "acceptanceCriteria") ?? "",
    pbi: formText(form, "pbi"),
    repos: form.getAll("repos").map(String).filter(Boolean),
    demonstration: guideInputs(form),
  };
}

// The form as it was sent, untrimmed: what the user sees again after a refusal.
function submittedValues(form: FormData): TaskFormValues {
  const text = (name: string) => String(form.get(name) ?? "");
  const scheduleId = formText(form, "scheduleId");

  return {
    guideInputs: Object.fromEntries([...form.entries()].filter(([key]) => key.startsWith("guide")).map(([key, value]) => [key, String(value)])),
    type: text("type"),
    title: text("title"),
    description: text("description"),
    acceptanceCriteria: text("acceptanceCriteria"),
    pbi: text("pbi"),
    repos: form.getAll("repos").map(String).filter(Boolean),
    scheduleId: scheduleId === null ? null : Number(scheduleId),
    cron: text("cron"),
    enabled: form.get("enabled") === "on",
  };
}

// The demonstration form's fields as task_create takes them; PowerLoom checks them and writes the task's input block.
// Null without the form: the description's own input block is checked instead.
function guideInputs(form: FormData) {
  if (formText(form, "type") !== DEMONSTRATION_TASK_TYPE || !form.has("guideMode")) {
    return null;
  }

  const value = (key: string) => String(form.get(key) ?? "").trim();
  const list = (key: string) => value(key).split(",").map(v => v.trim()).filter(Boolean);
  const action = value("guidePublishAction");
  const destination = action === "create"
    ? { action, site: value("guideSite"), space: value("guideSpace"), title: value("guidePageTitle"), parentId: value("guidePageId") }
    : action === "update"
      ? { action, site: value("guideSite"), space: value("guideSpace"), title: value("guidePageTitle"), pageId: value("guidePageId"), version: Number(value("guidePageVersion")), sections: value("guideSections") }
      : { action: "unspecified" };

  return {
    mode: value("guideMode"), url: value("guideUrl"),
    allowedOrigins: list("guideOrigins").length ? list("guideOrigins") : undefined,
    branch: value("guideBranch"), services: list("guideServices"),
    audience: value("guideAudience"), environment: value("guideEnvironment"), permittedActions: value("guideActions"),
    data: value("guideData"), owner: value("guideOwner"), release: value("guideRelease"), maskSelectors: list("guideMasks"), sensitiveTypes: list("guideSensitive"), startCookies: parseStartCookies(value("guideCookies")), destination,
  };
}
