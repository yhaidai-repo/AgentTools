import type { PlanMode } from "./models/PlanMode";
import type { PlanModeLevel } from "./models/PlanModeLevel";

export function planModeLevelOf(mode: PlanMode | null | undefined): PlanModeLevel {
  return mode?.level ?? "large";
}
