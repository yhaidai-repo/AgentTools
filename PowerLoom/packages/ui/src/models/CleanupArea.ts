import type { CleanupPeriod } from "./CleanupPeriod";

// One part of a vault's storage as the cleanup card shows it: the stores it sums; `color` is a CSS colour.
export interface CleanupArea {
  id: string;
  label: string;
  color: string;
  stores: string[];
  periods: CleanupPeriod[];
  /** Stands under an area whose keep periods are set elsewhere. */
  keptAs?: string;
}
