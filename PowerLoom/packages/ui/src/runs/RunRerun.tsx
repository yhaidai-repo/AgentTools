import type { RunListRow } from "@powerloom/core";
import { isRerunnableTask } from "@powerloom/core/src/rerunTask";
import type { ComponentType } from "react";
import { taskRunState } from "../lib/taskRunState";
import type { TaskButtonProps } from "../models/TaskButtonProps";

interface RunRerunProps {
  task: RunListRow["task"];
  isRunning?: boolean;
  /** The app's own buttons (they hold its server actions). */
  RerunButton: ComponentType<TaskButtonProps>;
  StopButton: ComponentType<TaskButtonProps>;
}

// Continue and Re-run for a run's task: offered when the task is finished or blocked; a task that is queued again says so. A run or a
// task still in progress offers Stop instead.
export function RunRerun({ task, isRunning = false, RerunButton, StopButton }: RunRerunProps) {
  if (!task) {
    return null;
  }

  if (isRunning || task.status === "in-progress") {
    return <StopButton adoId={task.pbiId} itemId={task.id} />;
  }

  if (isRerunnableTask(task)) {
    return <RerunButton adoId={task.pbiId} itemId={task.id} isPrimary />;
  }

  const state = taskRunState(task);

  return state ? <span className="muted">{task.id} {state}</span> : null;
}
