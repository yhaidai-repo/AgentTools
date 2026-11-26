import type { RunRecording } from "./RunRecording";

// The browser recordings one run of a task left, for the task page's links to the run page.
export interface TaskRunRecordings {
  runId: number;
  recordings: RunRecording[];
}
