import type { Outcome } from "@powerloom/action-sdk/protocol";

export interface ActionRunOptions {
  /** How many built-in actions this call may ask for; 20 when left out. */
  maxInvokes?: number;
  /** Asked once the script's process runs, before it gets the call: an error ends the process and is the outcome. */
  onStarted?: () => Promise<Outcome<void>>;
}
