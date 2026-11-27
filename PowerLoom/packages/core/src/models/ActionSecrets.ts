import type { Outcome } from "./Outcome";

// The secret store a user action's call reads from.
export interface ActionSecrets {
  secretValue(name: string): Promise<Outcome<string>>;
  /** Values to replace in everything a script gives back, besides the secrets of the call itself. */
  redactionValues(): Promise<string[]>;
}
