import type { ActionCallContext, Outcome } from "@powerloom/action-sdk/protocol";
import type { CalledActionEffect } from "./CalledActionEffect";

export interface ActionHost {
  /** Null when there is no built-in action of that name. */
  effectOf(actionName: string): CalledActionEffect | null;
  /**
   * Runs a built-in action as the caller; the input is unchecked JSON from the script. The signal fires when the
   * script's call fails while the action still runs: stop it then, as far as it can be stopped.
   */
  invoke(actionName: string, input: unknown, context: ActionCallContext, signal: AbortSignal): Promise<Outcome<unknown>>;
  secretValue(name: string): Promise<Outcome<string>>;
  /** Values to replace in everything a script gives back, besides the secrets of the call itself. */
  redactionValues(): Promise<string[]>;
}
