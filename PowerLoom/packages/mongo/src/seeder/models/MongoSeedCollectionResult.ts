import type { SeedStop } from "./SeedStop";

// What became of one collection: copied (or, in a dry run, what would be), stopped by a cap or the time and not written at
// all, skipped because the caps left no room, or failed (and rolled back).
export interface MongoSeedCollectionResult {
  collection: string;
  status: "copied" | "would copy" | "stopped" | "skipped" | "failed";
  documents: number;
  bytes: number;
  /** Documents the target collection held that `replace` removed (or would remove in a dry run). */
  replaced?: number;
  /** Indexes created on the target (or that would be). */
  indexes?: number;
  stoppedBy?: SeedStop;
  note?: string;
}
