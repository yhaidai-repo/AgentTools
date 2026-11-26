// Where one worker of an execution stands, in the words Coordination shows.
export type CoordinationWorkerStatus = "queued" | "running" | "answered" | "done" | "failed" | "stopped" | "blocked" | "waiting for approval";
