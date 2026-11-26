import type { ActionCallContext } from "./ActionCallContext.ts";

export interface CallMessage {
  type: "call";
  /** The script repeats it in its own messages, so printed text (an outside host's answer, say) never counts as one. */
  nonce: string;
  input: unknown;
  context: ActionCallContext;
  secrets: Record<string, string>;
}
