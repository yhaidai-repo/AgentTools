import { OPTIONAL_NOT_CALLED } from "@powerloom/core/src/models/FlowExecutionStep";

// How a step reads that only optional calls lead to and that no caller made: its callers are done, so nothing will start it.

/** What the step is called in a station, a card and a badge. */
export const OPTIONAL_NOT_CALLED_WORDS = "optional, not called";

export function isOptionalNotCalled(status: string | undefined): boolean {
  return status === OPTIONAL_NOT_CALLED;
}
