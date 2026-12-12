import type { RunsListRow } from "@powerloom/core";
import { isRerunnableTask } from "@powerloom/core/src/rerunTask";
import { taskRunState } from "../lib/taskRunState";

// A run can be selected for "Continue selected" when its task is finished or blocked; a task that already runs again
// (queued or in progress) says so in a dash's tooltip, since the checkbox column has no room for words.
export function RunSelect({ run, task }: { run: Pick<RunsListRow["run"], "id">; task: RunsListRow["task"] }) {
  if (!task) {
    return null;
  }

  if (!isRerunnableTask(task)) {
    const state = taskRunState(task);

    return state ? <span className="muted" title={`Can't continue: ${state}`}>–</span> : null;
  }

  return <input type="checkbox" name="taskId" value={task.id} aria-label={`Select RUN-${run.id}`} />;
}
