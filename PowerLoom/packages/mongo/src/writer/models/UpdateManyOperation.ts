import type { MongoDocument } from "./MongoDocument";

// Changes every document the filter matches with update operators ($set, $inc, …); never an upsert.
export interface UpdateManyOperation {
  op: "updateMany";
  collection: string;
  filter: MongoDocument;
  update: MongoDocument;
}
