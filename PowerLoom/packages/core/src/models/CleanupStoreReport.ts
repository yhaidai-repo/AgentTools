import type { CleanupTarget } from "./CleanupTarget";

// One store's share of a cleanup: what went (or would go), and `note` when nothing happened for a reason. `targets` are
// at most 200; `moreTargets` counts the rest. Reports saved before the targets were kept have none.
export interface CleanupStoreReport {
  store: string;
  items: number;
  bytes: number;
  note?: string | null;
  targets?: CleanupTarget[] | null;
  moreTargets?: number;
}
