export interface ActionCallContext {
  actor: string;
  vault: string;
  /** The agent run that made the call; null for a call from a chat. */
  runId: string | null;
}
