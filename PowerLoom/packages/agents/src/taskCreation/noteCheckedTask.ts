import type { DuplicateGuard } from "../DuplicateGuard";
import { noteCreatedTask } from "./noteCreatedTask";
import type { CreatedTask } from "./models/CreatedTask";
import type { WorkerCallGuard } from "./models/WorkerCallGuard";
import { workerCallProblems } from "./workerCallProblems";

// How create_task and hand_off note a task whose other checks are done: an orchestrated flow's checks come last, and say whether
// the call joins its worker's open task.
export function noteCheckedTask(task: CreatedTask, problems: string[], tasks: CreatedTask[], guard: DuplicateGuard, workers: WorkerCallGuard | undefined) {
  const note = () => checkAndNote(task, problems, tasks, guard, workers);

  return workers ? workers.inTurn(note) : note();
}

async function checkAndNote(task: CreatedTask, problems: string[], tasks: CreatedTask[], guard: DuplicateGuard, workers: WorkerCallGuard | undefined) {
  const checked = await workerCallProblems(task, tasks, problems, workers);
  const slot = checked.length === 0 ? await workers?.nodeTaskSlotOf(task) ?? null : null;

  return noteCreatedTask(task, checked, tasks, guard, slot);
}
