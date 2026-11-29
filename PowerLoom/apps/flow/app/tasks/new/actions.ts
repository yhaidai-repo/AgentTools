"use server";

import { createTaskAction, formApproval, isScheduleForm, newTaskFromForm, readUploads, submittedTaskValues, uploadsProblem, uploadTaskFiles, type Outcome } from "@powerloom/core";
import type { TaskActionResult } from "@powerloom/ui";
import { redirect } from "next/navigation";
import { runFlowServerAction } from "@/app/actions";
import { flowActionContext, runFlowAction } from "@/lib/actionContext";
import { createAndRun, createTaskWithFiles } from "@/lib/createAndRun";
import { requireVault } from "@/lib/currentVault";
import { saveFlowSchedule } from "@/lib/saveFlowSchedule";
import { executionUrl, taskUrl } from "@/lib/webUrl";
import type { NewTaskSteps } from "@/models/NewTaskSteps";
import type { Upload } from "@/models/Upload";

// Flow's New task for a flow (user decision 2026-11-09): the files are checked, the task is created for the flow's first agent,
// blocked until the flow starts, with its files; then the flow runs for it and the execution's page opens (lib/createAndRun). A
// refusal after the task exists links to it, still blocked for the flow, so it isn't created again and nothing runs it outside the flow.
export async function createTaskAndRunAction(flowId: string, _previous: TaskActionResult | null, form: FormData): Promise<TaskActionResult> {
  const result = await createAndRun(stepsOf(form, flowId), await readUploads(form, "file"));

  if (!result.ok) {
    return refusal(result.message, result.taskId, form);
  }

  redirect(executionUrl(result.executionId));
}

// Flow's New task without a flow: a plain task, run later from a flow's Run popover; its page opens. With a cron it saves a task schedule
// instead; a flow has its own Schedule trigger, so the form with a flow has no cron.
export async function createTaskServerAction(_previous: TaskActionResult | null, form: FormData): Promise<TaskActionResult> {
  if (isScheduleForm(form)) {
    return saveFlowSchedule(form);
  }

  const created = await createTaskWithFiles(stepsOf(form, null), await readUploads(form, "file"));

  if (!created.ok) {
    return refusal(created.message, created.taskId, form);
  }

  redirect(taskUrl(created.taskId));
}

// With a flow, the task goes to its first agent, blocked until that flow starts: only the flow's claim opens it.
function stepsOf(form: FormData, flowId: string | null): NewTaskSteps {
  return {
    checkFiles: (files) => uploadsProblem(flowActionContext(), files),
    createTask: () => createTask(form, flowId),
    attachFiles: (taskId, files) => attachFiles(taskId, files),
    runFlow: (taskId) => runFlowServerAction(flowId ?? "", { kind: "task", itemId: taskId }),
  };
}

async function createTask(form: FormData, flowId: string | null): Promise<Outcome<string>> {
  const created = await runFlowAction(createTaskAction, { ...newTaskFromForm(form), vault: await requireVault(), runConfig: runConfigOf(form, flowId), cron: null, flowId });

  if (!created.ok) {
    return created;
  }

  return created.value.taskId === null ? { ok: false, error: created.value.message } : { ok: true, value: created.value.taskId };
}

// A plain task takes the approval chosen on the form, as Management's does; a task for a flow takes the flow's.
function runConfigOf(form: FormData, flowId: string | null) {
  return flowId === null ? { approval: formApproval(form) } : null;
}

async function attachFiles(taskId: string, files: Upload[]): Promise<string | null> {
  const attached = await uploadTaskFiles(flowActionContext(), taskId, files);

  return attached.ok ? null : attached.error;
}

function refusal(message: string, taskId: string | null, form: FormData): TaskActionResult {
  const values = submittedTaskValues(form);

  return taskId === null ? { ok: false, message, values } : { ok: false, message, values, link: { label: taskId, href: taskUrl(taskId) } };
}
