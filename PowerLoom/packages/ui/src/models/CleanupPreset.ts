import type { CleanupPeriods } from "./CleanupPeriods";

// A named set of all keep periods.
export interface CleanupPreset {
  id: "keep-more" | "balanced" | "keep-less";
  label: string;
  periods: CleanupPeriods;
}
