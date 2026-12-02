import type { PlanModeLevel } from "./PlanModeLevel";

// The mode planning chose from the rubric (plan_mode), with its reason; implementation follows it and never chooses again.
export interface PlanMode {
  level: PlanModeLevel;
  reason: string;
  /** The level chosen first, when planning raised it; a mode is never lowered. */
  raisedFrom?: PlanModeLevel;
  /** The plan's .planning/quick/ folder (trivial and medium). */
  quickTask?: string;
}
