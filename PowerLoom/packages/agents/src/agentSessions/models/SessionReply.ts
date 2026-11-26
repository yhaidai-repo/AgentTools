// The worker's write_result, as the caller gets it.
export interface SessionReply {
  sessionId: string;
  runId: number;
  worker: string;
  status: "complete" | "partial" | "blocked";
  body: string;
  costUsd: number;
  /** Set when a limit or the user's Cancel stopped the worker after it recorded what it had: the reply is partial for that reason. */
  stoppedBy: string | null;
  /** The user cancelled the worker, so its session can't be continued. */
  isCancelled?: boolean;
}
