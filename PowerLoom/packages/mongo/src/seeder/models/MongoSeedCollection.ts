import type { MongoDocument } from "../../writer/models/MongoDocument";

// One collection to copy: the documents the filter matches (all when none), at most `limit` of them. `replace` empties the
// target collection inside the same transaction first; without it the documents are added to what is there.
export interface MongoSeedCollection {
  collection: string;
  filter?: MongoDocument;
  limit?: number;
  replace?: boolean;
  copyIndexes?: boolean;
}
