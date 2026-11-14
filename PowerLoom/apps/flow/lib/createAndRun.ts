import { filesNotAttachedMessage } from "@powerloom/core";
import type { CreateAndRunResult } from "@/models/CreateAndRunResult";
import type { NewTaskSteps } from "@/models/NewTaskSteps";
import type { TaskCreation } from "@/models/TaskCreation";
import type { Upload } from "@/models/Upload";

// New task's steps in the order that leaves nothing half done (bug of 2026-11-15: a refused .zip left a plain open task the
// dispatcher ran outside its flow): the files are checked before the task exists, and a task for a flow is created for its first
// agent but blocked (the step's createTask), so nothing but the flow's start opens it.

/** The task with its files: a refused file creates nothing. */
export async function createTaskWithFiles(steps: Pick<NewTaskSteps, "checkFiles" | "createTask" | "attachFiles">, files: Upload[]): Promise<TaskCreation> {
  const refused = await steps.checkFiles(files);

  if (refused !== null) {
    return { ok: false, message: refused, taskId: null };
  }

  const created = await steps.createTask();

  if (!created.ok) {
    return { ok: false, message: created.error, taskId: null };
  }

  const filesError = await steps.attachFiles(created.value, files);

  return filesError === null ? { ok: true, taskId: created.value } : { ok: false, message: filesNotAttachedMessage(created.value, filesError), taskId: created.value };
}

/** The task, its files and its flow's start: the execution, or the refusal with the task when it exists (still blocked for the flow). */
export async function createAndRun(steps: NewTaskSteps, files: Upload[]): Promise<CreateAndRunResult> {
  const created = await createTaskWithFiles(steps, files);

  if (!created.ok) {
    return created;
  }

  const started = await steps.runFlow(created.taskId);

  return started.ok ? { ok: true, executionId: started.value.executionId } : { ok: false, message: started.error, taskId: created.taskId };
}
