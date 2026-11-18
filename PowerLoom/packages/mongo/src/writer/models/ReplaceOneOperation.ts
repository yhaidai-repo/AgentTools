import type { MongoDocument } from "./MongoDocument";

// Replaces the first document the filter matches with another, whole; never an upsert.
export interface ReplaceOneOperation {
  op: "replaceOne";
  collection: string;
  filter: MongoDocument;
  replacement: MongoDocument;
}
