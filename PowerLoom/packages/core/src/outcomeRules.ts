import type { RunOutcome } from "./models/RunOutcome";

// A run the user stopped in PowerLoom: the run's abort signal, which only the user's stop and the budget fire, ends it
// as aborted (the budget's as budget-exceeded); a runner that died marks its runs failed.
export const USER_STOP_OUTCOME: RunOutcome = "aborted";

// A run a provider's usage limit stopped: its task is held until the limit resets and then starts again, so the run is
// not a failure and uses up none of the task's attempts.
export const USAGE_LIMIT_OUTCOME: RunOutcome = "rate-limited";

// Runs stopped before they finished, without failing. A budget stop is the budget doing its job (user decision
// 2026-10-13), a run the user stopped ended as asked (user decision 2026-10-29: a cancel by the user isn't a failed
// run) and a usage limit stop waits for the reset: every statistic counts them apart from the failures.
export const STOPPED_OUTCOMES: RunOutcome[] = ["budget-exceeded", USER_STOP_OUTCOME, USAGE_LIMIT_OUTCOME];

// Outcomes that aren't failures.
export const NOT_FAILED_OUTCOMES: RunOutcome[] = ["success", "no-op", "running", ...STOPPED_OUTCOMES];

export function isFailedOutcome(outcome: string): boolean {
  return !NOT_FAILED_OUTCOMES.includes(outcome as RunOutcome);
}

export function isStoppedOutcome(outcome: string): boolean {
  return STOPPED_OUTCOMES.includes(outcome as RunOutcome);
}
