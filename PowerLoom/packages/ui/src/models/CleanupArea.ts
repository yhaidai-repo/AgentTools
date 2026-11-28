import type { CleanupPeriod } from "./CleanupPeriod";
import type { LogRetentionPeriod } from "./LogRetentionPeriod";

// One part of a vault's storage as the cleanup card shows it: the stores it sums; `color` is a CSS colour.
export interface CleanupArea {
  id: string;
  label: string;
  color: string;
  stores: string[];
  periods: CleanupPeriod[];
  /** Keep periods of the agents' logs shown in this area's row: one value for every vault, not only this one. */
  logPeriods?: LogRetentionPeriod[];
}
