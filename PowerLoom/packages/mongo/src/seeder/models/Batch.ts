import type { Document } from "mongodb";

// Documents read from the source together, and their size in BSON bytes.
export interface Batch {
  documents: Document[];
  bytes: number;
}
