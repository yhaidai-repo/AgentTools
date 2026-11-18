// A session started without waiting: its id, and the worker keeps running.
export interface SessionStarted {
  sessionId: string;
  worker: string;
  /** Set when a call that waited gave up waiting: the worker is still running. */
  isStillRunning?: boolean;
}
