import type { TaskRow } from "@powerloom/core/src/models/TaskRow";
import { USAGE_LIMIT_OUTCOME, isFailedOutcome } from "@powerloom/core/src/outcomeRules";
import Link from "next/link";
import type { TaskHrefs } from "../models/TaskHrefs";

const SHOWN_RUNS = 2;

function runMark(outcome: string): string {
  if (outcome === "running") {
    return " …";
  }

  if (outcome === USAGE_LIMIT_OUTCOME) {
    return " ⏸";
  }

  return isFailedOutcome(outcome) ? " ✗" : " ✓";
}

// The task's latest runs; a failed one in rose, so it stays visible after a later success.
export function TaskRuns({ runs, hrefs }: { runs: TaskRow["runs"]; hrefs: TaskHrefs }) {
  if (runs.length === 0) {
    return null;
  }

  return (
    <span>
      {runs.slice(0, SHOWN_RUNS).map((run, index) => (
        <span key={run.id}>
          {index > 0 && ", "}
          <Link href={hrefs.run(run.id)} className={isFailedOutcome(run.outcome) ? "text-error" : undefined}>RUN-{run.id}{runMark(run.outcome)}</Link>
        </span>
      ))}
      {runs.length > SHOWN_RUNS && <> +{runs.length - SHOWN_RUNS}</>}
    </span>
  );
}
