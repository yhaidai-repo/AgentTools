// refused: not allowed or not startable; limit: the caller's calls or budget are used up; no-slot: every parallel slot is busy;
// failed: the worker's run failed or wrote no answer; timed-out: the worker ran out of time.
export type SessionFailureKind = "refused" | "limit" | "no-slot" | "failed" | "timed-out";
