import type { ExecutionView } from "./views";

/** The fresh read with the result texts the earlier read already had: a read without bodies leaves them out. */
export function withKnownBodies(fresh: ExecutionView, previous: ExecutionView | null): ExecutionView {
  if (previous === null) {
    return fresh;
  }

  const known = new Map(previous.runs.filter((run) => run.resultBody !== undefined).map((run) => [run.runId, run]));

  return { ...fresh, runs: fresh.runs.map((run) => bodyOf(run, known.get(run.runId))) };
}

function bodyOf(run: ExecutionView["runs"][number], known: ExecutionView["runs"][number] | undefined): ExecutionView["runs"][number] {
  if (run.resultBody !== undefined || !known) {
    return run;
  }

  return { ...run, resultBody: known.resultBody, resultItemsBody: known.resultItemsBody };
}

/** True when a live session has ended and its reply was never read. */
export function hasUnreadReplies(view: ExecutionView): boolean {
  return view.runs.some((run) => run.isLiveSession && run.outcome !== "running" && run.resultBody === undefined);
}
