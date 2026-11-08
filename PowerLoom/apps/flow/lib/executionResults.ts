import { loadTaskResultSets, type ResultSet } from "@powerloom/core";
import { localItem } from "@powerloom/db";
import { inArray } from "drizzle-orm";
import { getDb } from "./db";
import { runsByTask } from "./executionRuns";
import type { RunView } from "./views";

// One task of an execution with the runs that worked on it (oldest first) and what they wrote.
export interface TaskResults {
  taskId: string;
  runs: RunView[];
  sets: ResultSet[];
}

// What each task's runs wrote, one result set per kind with its versions (core's loadTaskResultSets, as the task page
// shows them), the tasks in the order they first ran.
export async function loadExecutionResults(runs: readonly RunView[]): Promise<TaskResults[]> {
  const byTask = runsByTask(runs);

  if (byTask.size === 0) {
    return [];
  }

  const rows = await getDb().select({ id: localItem.id, pbiId: localItem.pbiId, kind: localItem.kind, data: localItem.data }).from(localItem).where(inArray(localItem.id, [...byTask.keys()]));
  const tasks = new Map(rows.map((row) => [row.id, row]));

  return Promise.all([...byTask].map(async ([taskId, taskRuns]) => {
    const task = tasks.get(taskId);

    return { taskId, runs: taskRuns, sets: task ? await loadTaskResultSets(getDb(), task, taskRuns.map((run) => run.runId)) : [] };
  }));
}
