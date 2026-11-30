import Link from "next/link";
import { runTone } from "@/lib/stepLooks";
import { runUrl } from "@/lib/webUrl";
import type { StepRun } from "@/models/StepRun";

const SHOWN_RUNS = 1;

const RUN_MARKS: Record<string, string> = { running: " …", failed: " ✗", done: " ✓", open: " ⏸" };

export function runLabel(run: StepRun): string {
  return `RUN-${run.id}${RUN_MARKS[runTone(run.outcome)]}`;
}

// A step's latest run with its result, then "+N" for the older ones (all in the title); a failed one in rose.
export function StepRuns({ runs }: { runs: readonly StepRun[] }) {
  if (runs.length === 0) {
    return null;
  }

  return (
    <span className="step-runs" title={runs.map(runLabel).join(" ")}>
      {runs.slice(0, SHOWN_RUNS).map((run) => <Link key={run.id} href={runUrl(run.id)} className={`run-link ${runTone(run.outcome)}`}>{runLabel(run)}</Link>)}
      {runs.length > SHOWN_RUNS && <span className="faint">+{runs.length - SHOWN_RUNS}</span>}
    </span>
  );
}
