import type { ActionCallContext } from "./ActionCallContext.ts";
import type { Outcome } from "./Outcome.ts";

export interface ActionScriptContext extends ActionCallContext {
  /** Asks PowerLoom to run a built-in action the manifest lists under reads or writes. */
  call(action: string, input: unknown): Promise<Outcome<unknown>>;
  /** The value of a secret the manifest lists. */
  secret(name: string): string;
}
