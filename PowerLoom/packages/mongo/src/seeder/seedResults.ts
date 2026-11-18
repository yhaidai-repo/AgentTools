import type { MongoSeedCollection } from "./models/MongoSeedCollection";
import type { MongoSeedCollectionResult } from "./models/MongoSeedCollectionResult";
import type { SeedStop } from "./models/SeedStop";

/** A collection that was left alone, and why. */
export function skipped(entry: MongoSeedCollection, note: string, stoppedBy?: SeedStop): MongoSeedCollectionResult {
  return { collection: entry.collection, status: "skipped", documents: 0, bytes: 0, ...(stoppedBy ? { stoppedBy } : {}), note };
}

/** A collection not started because the copy had stopped before it. */
export function skippedAfterStop(entry: MongoSeedCollection, stoppedBy: SeedStop): MongoSeedCollectionResult {
  return skipped(entry, "not started: the copy had stopped before it", stoppedBy);
}

/** The words for a stop reason, as the notes use them. */
export function limitNameOf(stop: SeedStop): string {
  return stop === "time" ? "time limit" : stop === "error" ? "error" : `cap on ${stop}`;
}
