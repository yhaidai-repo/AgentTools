// What one call of the seeder may cost: collections, documents and bytes copied in all, the time it may take, and the batch size.
export interface MongoSeedLimits {
  maxCollections: number;
  maxDocuments: number;
  maxBytes: number;
  maxTimeMs: number;
  batchDocuments: number;
}
