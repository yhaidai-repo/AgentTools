import { periodOf } from "@powerloom/core";
import type { RunScope } from "@/models/RunScope";

// The widest period the period switch offers: the runs of a flow you came to see should not vanish because they are
// older than this week.
const FLOW_PERIOD = "30d";

// The period the address asks for; without one, this week for all flow runs and the widest period for a flow. An
// execution lists from its own start, so it has none ("").
export function runsPeriodOf(requested: string | undefined, scope: RunScope | null): string {
  if (scope?.kind === "execution") {
    return "";
  }

  return periodOf(requested ?? (scope ? FLOW_PERIOD : undefined));
}
