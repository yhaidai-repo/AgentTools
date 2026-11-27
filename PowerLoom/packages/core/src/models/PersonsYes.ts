import type { Outcome } from "./Outcome";

/** A person's yes to one call. */
export interface PersonsYes {
  /** Takes it for the call that is starting; an error says why that call may not start after all. */
  take(): Promise<Outcome<void>>;
}
