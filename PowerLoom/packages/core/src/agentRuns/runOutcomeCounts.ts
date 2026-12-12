import type { RunOutcomeGroupCounts } from "../models/RunOutcomeGroupCounts";
import { outcomeGroupOf } from "./runOutcomes";

export function groupCountsOf(byOutcome: Map<string, number>): RunOutcomeGroupCounts {
  const counts: RunOutcomeGroupCounts = { all: 0, running: 0, failed: 0, stopped: 0, succeeded: 0 };

  for (const [outcome, runs] of byOutcome) {
    counts.all += runs;
    counts[outcomeGroupOf(outcome)] += runs;
  }

  return counts;
}

// The outcomes the list holds that belong to the group, for the query's filter; null = every outcome.
export function outcomesOfGroup(byOutcome: Map<string, number>, group: string): string[] | null {
  if (group === "") {
    return null;
  }

  return [...byOutcome.keys()].filter((outcome) => outcomeGroupOf(outcome) === group);
}
