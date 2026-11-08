"use server";

import { createTaskCommand, filesNotAttachedMessage, formApproval, newTaskFromForm, readUploads, submittedTaskValues, uploadTaskFiles, type Outcome } from "@powerloom/core";
import type { TaskActionResult } from "@powerloom/ui";
import { redirect } from "next/navigation";
import { runFlowAction } from "@/app/actions";
import { flowCommandContext, runFlowCommand } from "@/lib/commandContext";
import { requireVault } from "@/lib/currentVault";
import { executionUrl, taskUrl } from "@/lib/webUrl";
import type { TaskCreation } from "@/models/TaskCreation";

// Flow's New task for a flow (user decision 2026-11-09): the task is created with its files and its approval, then the
// flow runs for it and the execution's page opens. A refusal after the task exists links to it, so it isn't created again.
export async function createTaskAndRunAction(flowId: string, _previous: TaskActionResult | null, form: FormData): Promise<TaskActionResult> {
  const created = await createTaskWithFiles(form);

  if (!created.ok) {
    return created.result;
  }

  const started = await runFlowAction(flowId, { kind: "task", itemId: created.taskId });

  if (!started.ok) {
    return refusedAfterCreating(created.taskId, started.error, form);
  }

  redirect(executionUrl(started.value.executionId));
}

// Flow's New task without a flow: a plain task, run later from a flow's Run popover; its page opens.
export async function createTaskAction(_previous: TaskActionResult | null, form: FormData): Promise<TaskActionResult> {
  const created = await createTaskWithFiles(form);

  if (!created.ok) {
    return created.result;
  }

  redirect(taskUrl(created.taskId));
}

async function createTaskWithFiles(form: FormData): Promise<TaskCreation> {
  const created = await createTask(form);

  if (!created.ok) {
    return { ok: false, result: { ok: false, message: created.error, values: submittedTaskValues(form) } };
  }

  const filesError = await attachFiles(created.value, form);

  if (filesError !== null) {
    return { ok: false, result: refusedAfterCreating(created.value, filesNotAttachedMessage(created.value, filesError), form) };
  }

  return { ok: true, taskId: created.value };
}

async function createTask(form: FormData): Promise<Outcome<string>> {
  const created = await runFlowCommand(createTaskCommand, { ...newTaskFromForm(form), vault: await requireVault(), runConfig: { approval: formApproval(form) }, cron: null });

  if (!created.ok) {
    return created;
  }

  return created.value.taskId === null ? { ok: false, error: created.value.message } : { ok: true, value: created.value.taskId };
}

async function attachFiles(taskId: string, form: FormData): Promise<string | null> {
  const attached = await uploadTaskFiles(flowCommandContext(), taskId, await readUploads(form, "file"));

  return attached.ok ? null : attached.error;
}

function refusedAfterCreating(taskId: string, message: string, form: FormData): TaskActionResult {
  return { ok: false, message, values: submittedTaskValues(form), link: { label: taskId, href: taskUrl(taskId) } };
}
