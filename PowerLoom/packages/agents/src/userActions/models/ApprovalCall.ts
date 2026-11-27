import type { Action } from "@powerloom/core";

/** One call of a user action that needs a person's yes. */
export interface ApprovalCall {
  action: Action<unknown, unknown>;
  input: unknown;
  inputHash: string;
}
