import type { ToolCallOutcomes } from "@powerloom/core";
import type { BarPart } from "@/models/BarPart";

// A tool's calls by outcome as a stacked bar's parts, in the legend's order.
export const CALL_OUTCOMES: Pick<BarPart, "label" | "className">[] = [
  { label: "ok", className: "call-ok" },
  { label: "refused", className: "call-refused" },
  { label: "denied", className: "call-denied" },
  { label: "failed", className: "call-failed" },
];

export function outcomeParts(outcomes: ToolCallOutcomes): BarPart[] {
  const counts = [outcomes.ok, outcomes.refused, outcomes.denied, outcomes.failed];

  return CALL_OUTCOMES.map((outcome, index) => ({ ...outcome, value: counts[index] }));
}
