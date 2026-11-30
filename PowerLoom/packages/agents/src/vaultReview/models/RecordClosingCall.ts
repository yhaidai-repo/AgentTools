import type { RecordEvidence } from "./RecordEvidence";
import type { RecordRef } from "./RecordRef";

// The vault review's call of register_close: the record, why it is settled and the vault's own words that show it.
export interface RecordClosingCall {
  vault: string;
  /** The register note, relative to the vault root. */
  path: string;
  id: string;
  status: "fixed" | "resolved" | "duplicate";
  /** Duplicate only: the record this one repeats. */
  duplicateOf: RecordRef | null;
  decision: string;
  evidence: RecordEvidence[];
}
