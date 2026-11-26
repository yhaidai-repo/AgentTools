// The pure rule modules by path: the browser bundle must not pull core's barrel, which reaches the database driver.
import { RUN_OUTCOME_GROUPS, outcomeGroupOf } from "@powerloom/core/src/agentRuns/runOutcomes";
import { USAGE_LIMIT_OUTCOME, USER_STOP_OUTCOME, isFailedOutcome } from "@powerloom/core/src/outcomeRules";
import type { RunOutcomeGroup } from "@powerloom/core/src/models/RunOutcomeGroup";
import type { RunEndPanel } from "../models/RunEndPanel";

export { RUN_OUTCOME_GROUPS, outcomeGroupOf };
export type { RunOutcomeGroup };

const BUDGET_STOP = "budget-exceeded";

// The outcome group the address asks for, or "" (all) for none or an unknown one.
export function outcomeKeyOf(requested: string | undefined): string {
  return RUN_OUTCOME_GROUPS.find((group) => group.key === requested)?.key ?? "";
}

// The dot of a run's outcome: pulsing while it runs, amber when its budget or the provider's usage limit stopped it (neither done nor failed), grey
// and still when the user stopped it (ended as asked), rose when it failed, teal otherwise.
export function outcomeDot(outcome: string | null): string {
  if (outcome === "running") {
    return "running";
  }

  if (outcome === BUDGET_STOP || outcome === USAGE_LIMIT_OUTCOME) {
    return "warn";
  }

  if (outcome === USER_STOP_OUTCOME) {
    return "off";
  }

  return outcome && isFailedOutcome(outcome) ? "error" : "ok";
}

// The panel beside a run's trace that says how it ended: a neutral one when the user stopped it or the provider's usage limit
// did (its page says when the provider runs again), the failure when it failed, none otherwise.
export function runEndPanel(outcome: string): RunEndPanel | null {
  if (outcome === USER_STOP_OUTCOME) {
    return { title: "Stopped", tone: null };
  }

  if (outcome === USAGE_LIMIT_OUTCOME) {
    return { title: "Usage limit", tone: null };
  }

  return isFailedOutcome(outcome) ? { title: "Failure", tone: "error" } : null;
}
