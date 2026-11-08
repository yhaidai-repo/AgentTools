import { outcomeDot } from "@powerloom/ui";
import Link from "next/link";
import type { RunView } from "@/lib/views";

// One tab per run, oldest to newest: the outcome and RUN-n. The selected tab is the run whose result is shown, with a ↗ to
// its page; the others only switch the result.
export function RunTabs({ runs, selected, hrefOf }: { runs: RunView[]; selected: RunView; hrefOf: (run: RunView) => string }) {
  return (
    <nav className="seg small run-tabs end" aria-label="Runs">
      {runs.map((run) => (
        <RunTab key={run.runId} run={run} isSelected={run.runId === selected.runId} href={hrefOf(run)} />
      ))}
    </nav>
  );
}

function RunTab({ run, isSelected, href }: { run: RunView; isSelected: boolean; href: string }) {
  return (
    <>
      <Link href={href} scroll={false} replace className={isSelected ? "run-outcome active" : "run-outcome"} title={run.outcome}>
        <span className={`dot ${outcomeDot(run.outcome)}`} />RUN-{run.runId}
      </Link>
      {isSelected && <Link href={run.runUrl} className="run-open" title={`Open RUN-${run.runId}`}>↗</Link>}
    </>
  );
}
