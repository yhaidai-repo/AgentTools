import type { ExecutionBadge } from "@/models/ExecutionBadge";
import type { ExecutionGroup } from "@/models/ExecutionGroup";

// The pills that need a person: waiting for you, and blocked (nothing moves until someone looks).
const NEEDS_YOU_TONES: readonly string[] = ["waits", "blocked"];

/** Whether the pill asks for a person's attention. */
export function needsYou(badge: ExecutionBadge): boolean {
  return NEEDS_YOU_TONES.includes(badge.tone);
}

/** The group of the Executions list an execution sits in, from its pill and whether it still runs. */
export function groupOf(badge: ExecutionBadge, isRunning: boolean): ExecutionGroup {
  if (needsYou(badge)) {
    return "needs-you";
  }

  return isRunning ? "running" : "finished";
}

const HEADINGS: Record<ExecutionGroup, string> = { "needs-you": "Needs you", running: "Running", finished: "Finished" };

/** The small heading over a group. */
export function groupHeading(group: ExecutionGroup): string {
  return HEADINGS[group];
}
