import type { ActionCallContext } from "@powerloom/action-sdk/protocol";

export interface ActionCall {
  input: unknown;
  context: ActionCallContext;
}
