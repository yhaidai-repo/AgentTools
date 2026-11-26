import type { Outcome } from "@powerloom/action-sdk/protocol";

export interface ActionRun {
  outcome: Outcome<unknown>;
  /** What the script printed to stdout besides its messages, and the host's notes on refused requests. */
  log: string;
  /** The start of what the script and Deno wrote to stderr. */
  stderr: string;
}
