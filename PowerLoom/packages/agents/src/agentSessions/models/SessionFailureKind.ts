// refused: not allowed or not startable; limit: the caller's calls or budget are used up; no-slot: every parallel slot is busy;
// failed: the worker's run failed or wrote no answer; timed-out: the worker ran out of time; approval: the user must approve the
// worker first (an orchestrated flow's asking edge); cancelled: the user cancelled the worker before it answered.
export type SessionFailureKind = "refused" | "approval" | "limit" | "no-slot" | "failed" | "timed-out" | "cancelled";
