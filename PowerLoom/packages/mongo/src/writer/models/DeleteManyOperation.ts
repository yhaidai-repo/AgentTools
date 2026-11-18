import type { MongoDocument } from "./MongoDocument";

// Removes every document the filter matches.
export interface DeleteManyOperation {
  op: "deleteMany";
  collection: string;
  filter: MongoDocument;
}
