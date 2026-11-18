import type { MongoDocument } from "./MongoDocument";

// Adds documents to a collection; each without an _id gets one.
export interface InsertManyOperation {
  op: "insertMany";
  collection: string;
  documents: MongoDocument[];
}
