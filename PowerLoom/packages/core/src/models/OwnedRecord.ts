import type { OwnerFamily } from "./OwnerFamily";

// One record an action or a reference addresses: its family and its id within the family (a ParsedRef is one).
export interface OwnedRecord {
  family: OwnerFamily;
  id: string;
  /** FACT only: the project whose facts register holds it. */
  project?: string;
}
