import type { RunOutcomeGroupCounts } from "@powerloom/core";
import Link from "next/link";
import { RUN_OUTCOME_GROUPS } from "../lib/runOutcomes";

interface OutcomePillsProps {
  /** The runs of the period per outcome group, before the outcome filter. */
  counts: RunOutcomeGroupCounts;
  /** The chosen group's key; "" = all. */
  outcome: string;
  /** The page's address for an outcome group ("" = all); the page keeps its other filters. */
  hrefOf: (outcome: string) => string;
}

// The Runs page's outcome pills with their counts: all, running, failed, stopped, succeeded.
export function OutcomePills({ counts, outcome, hrefOf }: OutcomePillsProps) {
  return (
    <nav className="status-pills runs-pills" aria-label="Filter by outcome">
      <Link href={hrefOf("")} className={outcome === "" ? "status-pill on" : "status-pill"}>All <b>{counts.all}</b></Link>
      {RUN_OUTCOME_GROUPS.map((group) => (
        <Link key={group.key} href={hrefOf(group.key)} className={outcome === group.key ? "status-pill on" : "status-pill"}>
          {group.label} <b>{counts[group.key]}</b>
        </Link>
      ))}
    </nav>
  );
}
