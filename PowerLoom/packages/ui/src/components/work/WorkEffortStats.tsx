import { agentTimeHint } from "../../lib/agentTimeHint";
import { formatDuration, formatTokens, formatUsdCell } from "../../lib/format";
import { runCountsNote } from "../../lib/runCountsNote";
import type { WorkTotals } from "../../models/WorkTotals";
import { WorkStat } from "./WorkStat";

const INCOMPLETE_COST_HINT = "Estimated: includes runs counted at their token cost";

interface WorkEffortStatsProps {
  totals: WorkTotals;
  /** How many of the runs failed. */
  failed?: number;
  /** How many of the runs were stopped by a person: not failures. */
  cancelled?: number;
  /** The span the totals cover, added to each label, e.g. "30 days". */
  period?: string;
  /** Off where the item is itself one run. */
  showRuns?: boolean;
  /** Replaces the Cost tile's own hint, e.g. with the token split. */
  costHint?: string;
}

// What agents spent on a work item, the same three tiles on every header: Runs, Agent time and Cost.
export function WorkEffortStats({ totals, failed = 0, cancelled = 0, period, showRuns = true, costHint }: WorkEffortStatsProps) {
  const suffix = period ? ` · ${period}` : "";
  const defaultCostHint = totals.accountingComplete === false ? INCOMPLETE_COST_HINT : undefined;

  return (
    <>
      {showRuns && <WorkStat label={`Runs${suffix}`} value={String(totals.runs)} note={runCountsNote(failed, cancelled)} />}
      <WorkStat label={`Agent time${suffix}`} value={formatDuration(totals.durationMs)} hint={agentTimeHint(totals)} />
      <WorkStat label={`Cost${suffix}`} value={formatUsdCell(totals.costUsd, totals.accountingComplete)} note={`${formatTokens(totals.tokens)} tokens`} hint={costHint ?? defaultCostHint} />
    </>
  );
}
