import { runTone } from "./stepLooks";
import type { RunView } from "./views";

// The runs of an execution grouped by their task, in the order the tasks first ran. A worker's agent session is listed under the
// task of the run that asked, for the count and the cost; it wrote no result of that task, so it is not one of its runs here.
export function runsByTask(runs: readonly RunView[]): Map<string, RunView[]> {
  const byTask = new Map<string, RunView[]>();

  for (const run of runs.filter((candidate) => candidate.parentRunId === null)) {
    byTask.set(run.taskId, [...(byTask.get(run.taskId) ?? []), run]);
  }

  return byTask;
}

// The runs' outcomes in one line, so a page can tell that a run started or ended since it was drawn.
export function runsSignature(runs: readonly RunView[]): string {
  return runs.map((run) => `${run.runId}:${run.outcome}`).join(",");
}

// What the execution page's server-drawn parts (the results and Coordination) show, in one line: they are drawn again when it changes.
export function drawnSignature(view: { runs: readonly RunView[]; coordinationSignature?: string | null }): string {
  return `${runsSignature(view.runs)}#${view.coordinationSignature ?? ""}`;
}

// Failed runs, and the runs a person stopped (aborted) counted apart: stopping a run, or cancelling the execution, is no failure.
export function runCountsOf(runs: readonly RunView[]): { failed: number; cancelled: number } {
  const cancelled = runs.filter((run) => run.outcome === "aborted").length;
  const failed = runs.filter((run) => runTone(run.outcome) === "failed").length - cancelled;

  return { failed, cancelled };
}

// The runs in progress right now (parallel nodes can have several).
export function runningRunsOf(runs: readonly RunView[]): RunView[] {
  return runs.filter((run) => run.outcome === "running");
}
