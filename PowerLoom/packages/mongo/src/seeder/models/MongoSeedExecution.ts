import type { MongoSeedCollectionResult } from "./MongoSeedCollectionResult";
import type { SeedStop } from "./SeedStop";

// A copy that ran: each collection in order, and why it stopped early, if it did.
export interface MongoSeedExecution {
  sourceDatabase: string;
  targetDatabase: string;
  dryRun: boolean;
  collections: MongoSeedCollectionResult[];
  stoppedBy?: SeedStop;
}
