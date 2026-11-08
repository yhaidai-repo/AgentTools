import type { RunListRow } from "@powerloom/core";
import Link from "next/link";
import { RUN_OUTCOME_GROUPS, outcomeGroupOf } from "../lib/runOutcomes";

interface OutcomePillsProps {
  /** Every run of the period, before the outcome filter: the pills count them. */
  rows: RunListRow[];
  /** The chosen group's key; "" = all. */
  outcome: string;
  /** The page's address for an outcome group ("" = all); the page keeps its other filters. */
  hrefOf: (outcome: string) => string;
}

// The Runs page's outcome pills with their counts: all, running, failed, stopped, succeeded.
export function OutcomePills({ rows, outcome, hrefOf }: OutcomePillsProps) {
  return (
    <nav className="status-pills runs-pills" aria-label="Filter by outcome">
      <Link href={hrefOf("")} className={outcome === "" ? "status-pill on" : "status-pill"}>All <b>{rows.length}</b></Link>
      {RUN_OUTCOME_GROUPS.map((group) => (
        <Link key={group.key} href={hrefOf(group.key)} className={outcome === group.key ? "status-pill on" : "status-pill"}>
          {group.label} <b>{rows.filter((row) => outcomeGroupOf(row.run.outcome) === group.key).length}</b>
        </Link>
      ))}
    </nav>
  );
}
