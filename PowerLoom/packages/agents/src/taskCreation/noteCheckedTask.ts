import type { DuplicateGuard } from "../DuplicateGuard";
import { joinNote, type JoinGuard } from "./joinNote";
import { noteCreatedTask } from "./noteCreatedTask";
import type { CreatedTask } from "./models/CreatedTask";
import type { WorkerCallGuard } from "./models/WorkerCallGuard";
import { workerCallProblems } from "./workerCallProblems";

// How task_create and hand_off note a task whose other checks are done: an orchestrated flow's checks come last, and say whether
// the call joins its worker's open task. A flow without workers says only that a chosen model can't apply to a task it joins.
export function noteCheckedTask(task: CreatedTask, problems: string[], tasks: CreatedTask[], guard: DuplicateGuard, workers: WorkerCallGuard | undefined, joins?: JoinGuard) {
  const note = () => checkAndNote(task, problems, tasks, guard, workers, joins);

  return workers ? workers.inTurn(note) : note();
}

async function checkAndNote(task: CreatedTask, problems: string[], tasks: CreatedTask[], guard: DuplicateGuard, workers: WorkerCallGuard | undefined, joins: JoinGuard | undefined) {
  const checked = await workerCallProblems(task, tasks, problems, workers);

  if (checked.length > 0) {
    return noteCreatedTask(task, checked, tasks, guard);
  }

  const slot = await workers?.nodeTaskSlotOf(task) ?? null;
  const modelNote = slot ? null : await joinNote(task, joins);

  return noteCreatedTask(task, checked, tasks, guard, slot, modelNote);
}
