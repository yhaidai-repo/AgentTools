import type { RunOutcome } from "./models/RunOutcome";

// A run the user stopped in PowerLoom: the run's abort signal, which only the user's stop and the budget fire, ends it
// as aborted (the budget's as budget-exceeded); a runner that died marks its runs failed.
export const USER_STOP_OUTCOME: RunOutcome = "aborted";

// Runs stopped before they finished, without failing. A budget stop is the budget doing its job (user decision
// 2026-10-13) and a run the user stopped ended as asked (user decision 2026-10-29: a cancel by the user isn't a failed
// run): every statistic counts both apart from the failures.
export const STOPPED_OUTCOMES: RunOutcome[] = ["budget-exceeded", USER_STOP_OUTCOME];

// Outcomes that aren't failures.
export const NOT_FAILED_OUTCOMES: RunOutcome[] = ["success", "no-op", "running", ...STOPPED_OUTCOMES];

export function isFailedOutcome(outcome: string): boolean {
  return !NOT_FAILED_OUTCOMES.includes(outcome as RunOutcome);
}

export function isStoppedOutcome(outcome: string): boolean {
  return STOPPED_OUTCOMES.includes(outcome as RunOutcome);
}
