import type { SubscriptionUsage } from "./models/SubscriptionUsage";

// When a run's subscription runs again: the latest reset among the windows it found used up (utilization 1) that reset
// after `now`, since the subscription is out until every used-up window has reset. Null when the run saw no such window.
export function exhaustedUntil(windows: SubscriptionUsage[], now = new Date()): Date | null {
  const resets = windows
    .filter((window) => window.endUtilization >= 1 && window.resetsAt !== null)
    .map((window) => new Date(window.resetsAt!))
    .filter((resetsAt) => resetsAt.getTime() > now.getTime());

  return resets.length === 0 ? null : new Date(Math.max(...resets.map((resetsAt) => resetsAt.getTime())));
}
