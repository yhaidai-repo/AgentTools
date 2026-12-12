import type { UsageRecord } from "@agenttools/usage";
import type { RunsListRun } from "./RunsListRun";
import type { RunsListTask } from "./RunsListTask";

// One row of the Runs list: the run, the task it worked on, and its usage record once it ended.
export interface RunsListRow {
  run: RunsListRun;
  task: RunsListTask | null;
  usage: UsageRecord | null;
}
