import type { ActionRunForm, Outcome } from "@powerloom/core";

// A run's own call of an action whose write the run holds until it succeeds: what the agent's call says and takes, and
// how it is noted for the run's commit.
export interface StagedCall<I> extends ActionRunForm<I> {
  /** Checks the call and notes it; nothing is written yet. */
  note(input: I): Promise<Outcome<{ text: string }>>;
  /** The input of a call a conversation kept, in the fields the call takes now; left out when they never differed. */
  earlierInput?(input: unknown): unknown;
}
