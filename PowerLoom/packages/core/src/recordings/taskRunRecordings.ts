import type { ItemPage } from "../tasks/itemPage";
import type { TaskRunRecordings } from "../models/TaskRunRecordings";
import { listRunRecordings } from "./runRecordings";

// The task kinds whose agents record the browser (autotest, demonstration); the page reads the volume only for them.
const RECORDING_KINDS = new Set(["test", "demonstration"]);

// The browser recordings each run of the task left in the recordings volume.
export async function taskRunRecordings(page: ItemPage): Promise<TaskRunRecordings[]> {
  if (!RECORDING_KINDS.has(page.detail.item.kind)) {
    return [];
  }

  return Promise.all(page.detail.runs.map(async (run) => ({ runId: run.id, recordings: await listRunRecordings(run.id) })));
}
