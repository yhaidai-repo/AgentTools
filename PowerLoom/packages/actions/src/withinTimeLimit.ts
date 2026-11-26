import type { Outcome } from "@powerloom/action-sdk/protocol";
import { MAX_TIMEOUT_SECONDS } from "./limits";
import { within } from "./within";

export function timeLimitSeconds(requestedSeconds: number): number {
  return Math.min(requestedSeconds, MAX_TIMEOUT_SECONDS);
}

export function withinTimeLimit(requestedSeconds: number, work: Promise<Outcome<unknown>>): Promise<Outcome<unknown>> {
  const seconds = timeLimitSeconds(requestedSeconds);

  return within(seconds * 1000, work, { ok: false, error: `The action didn't finish within ${seconds} seconds.` });
}
