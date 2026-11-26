import type { CreatedTask } from "./models/CreatedTask";
import type { WorkerCallGuard } from "./models/WorkerCallGuard";
import { USER } from "./taskTargets";

// Asked last, and only about a task with no other problem: the guard may ask the user to approve the worker, which only a task that
// would otherwise be created should do.
export async function workerCallProblems(task: CreatedTask, noted: readonly CreatedTask[], problems: string[], guard: WorkerCallGuard | undefined): Promise<string[]> {
  if (!guard || task.assignee === USER || problems.length > 0) {
    return problems;
  }

  const problem = await guard.taskRefusalOf(task, noted);

  return problem ? [problem] : [];
}
