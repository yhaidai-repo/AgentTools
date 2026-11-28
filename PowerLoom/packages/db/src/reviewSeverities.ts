import { reviewSeverity } from "./schema";

type ReviewSeverity = (typeof reviewSeverity.enumValues)[number];

// Only blocker and major comments block merge approval; minor and nit comments are suggestions that stay open for an
// answer but never hold the merge (user decision 2026-11-18).
export const BLOCKING_SEVERITIES = ["blocker", "major"] as const satisfies readonly ReviewSeverity[];

export function isBlockingSeverity(severity: ReviewSeverity): boolean {
  return (BLOCKING_SEVERITIES as readonly ReviewSeverity[]).includes(severity);
}
