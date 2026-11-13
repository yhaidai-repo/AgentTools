import type { RefFamily } from "./RefFamily";

// A reference as refParser classifies it: its family, the id within the family and, for PBI and TASK, the version asked for.
export interface ParsedRef {
  family: RefFamily;
  id: string;
  version?: string;
  /** FACT only: the project whose facts register holds it (`shop/FACT-12`); left out, every project of the vault is searched. */
  project?: string;
}
