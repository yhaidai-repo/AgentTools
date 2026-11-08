"use server";

import { createTaskCommand, filesNotAttachedMessage, formApproval, newTaskFromForm, readUploads, submittedTaskValues, uploadTaskFiles, type Outcome } from "@powerloom/core";
import type { TaskActionResult } from "@powerloom/ui";
import { redirect } from "next/navigation";
import { runFlowAction } from "@/app/actions";
import { flowCommandContext, runFlowCommand } from "@/lib/commandContext";
import { requireVault } from "@/lib/currentVault";
import { executionUrl, taskUrl } from "@/lib/webUrl";

// Flow's New task (user decision 2026-11-09): the task is created with its files and its approval, then the flow runs
// for it and the execution's page opens. A refusal after the task exists links to it, so it isn't created again.
export async function createTaskAndRunAction(flowId: string, _previous: TaskActionResult | null, form: FormData): Promise<TaskActionResult> {
  const created = await createTask(form);

  if (!created.ok) {
    return { ok: false, message: created.error, values: submittedTaskValues(form) };
  }

  const taskId = created.value;
  const filesError = await attachFiles(taskId, form);

  if (filesError !== null) {
    return refusedAfterCreating(taskId, filesNotAttachedMessage(taskId, filesError), form);
  }

  const started = await runFlowAction(flowId, { kind: "task", itemId: taskId });

  if (!started.ok) {
    return refusedAfterCreating(taskId, started.error, form);
  }

  redirect(executionUrl(started.value.executionId));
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
