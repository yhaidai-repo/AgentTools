import type { RunView } from "./views";

// The runs of an execution grouped by their task, in the order the tasks first ran.
export function runsByTask(runs: readonly RunView[]): Map<string, RunView[]> {
  const byTask = new Map<string, RunView[]>();

  for (const run of runs) {
    byTask.set(run.taskId, [...(byTask.get(run.taskId) ?? []), run]);
  }

  return byTask;
}

// The runs' outcomes in one line, so a page can tell that a run started or ended since it was drawn.
export function runsSignature(runs: readonly RunView[]): string {
  return runs.map((run) => `${run.runId}:${run.outcome}`).join(",");
}

// The runs in progress right now (parallel nodes can have several).
export function runningRunsOf(runs: readonly RunView[]): RunView[] {
  return runs.filter((run) => run.outcome === "running");
}
