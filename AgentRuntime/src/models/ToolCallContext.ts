// What a running tool call may do besides answering: tell the run's trace how a long call is getting on.
export interface ToolCallContext {
  /** The model's id of this call, as the run's events name it; absent where the adapter isn't told it. */
  callId?: string;
  /** A short status of the call (a restore's step, its time left); the trace shows it as a `tool_progress` event. */
  progress(detail: string): void;
}
