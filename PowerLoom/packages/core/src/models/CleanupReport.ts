import type { CleanupStoreReport } from "./CleanupStoreReport";

// A vault's cleanup as PowerLoom reports it (the last run, or a preview): per store what went or would go.
export interface CleanupReport {
  ranAt: string;
  dryRun: boolean;
  stores: CleanupStoreReport[];
  errors: string[];
  bytes?: number;
  items?: number;
}
