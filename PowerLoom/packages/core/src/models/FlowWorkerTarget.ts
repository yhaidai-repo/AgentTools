// What a Cancel of one worker of an execution ends: an agent session's worker run, or a worker's task.
export type FlowWorkerTarget =
  | { kind: "session"; runId: number }
  | { kind: "task"; taskId: string };
