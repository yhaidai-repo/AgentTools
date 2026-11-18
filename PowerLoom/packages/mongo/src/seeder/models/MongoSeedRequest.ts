import type { MongoSeedCollection } from "./MongoSeedCollection";

// A copy from one database of the source server into one database of a Local Mongo, collection by collection.
export interface MongoSeedRequest {
  sourceDatabase: string;
  targetDatabase: string;
  collections: MongoSeedCollection[];
  dryRun?: boolean;
}
