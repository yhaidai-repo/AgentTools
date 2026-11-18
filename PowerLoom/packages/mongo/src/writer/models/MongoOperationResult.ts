// What one operation did, from the server: counts, and the ids an insert gave.
export interface MongoOperationResult {
  op: string;
  collection: string;
  inserted?: number;
  matched?: number;
  modified?: number;
  deleted?: number;
  insertedIds?: string[];
}
