import type { EstimateStage } from "./EstimateStage";

// One record_estimate call. Human h = a developer without an agent; agent h = an agent implementing it (user decision
// 2026-10-02).
export interface EstimateDraft {
  humanHours: number;
  agentHours: number;
  /** The user's own time over the stages; null for an estimate without stages. */
  userHours: number | null;
  stages: EstimateStage[] | null;
  /** 1 trivial … 5 cross-system or unclear; null when the agent didn't rate it. */
  complexity: number | null;
  confidence: "high" | "medium" | "low" | null;
  /** What drives the numbers. */
  basis: string;
}
