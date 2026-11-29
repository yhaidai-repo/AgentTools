/** A tool call a spawned thread made, as its `_meta` names it. */
export interface CodexSubAgentCall {
  threadId: string;
  /** The model reply the call belongs to. */
  turnId: string;
}
