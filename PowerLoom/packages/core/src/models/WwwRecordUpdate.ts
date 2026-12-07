import type { RecordWorkContext } from "@powerloom/vault";

// A change to a logged WWW record: only the fields given change.
export interface WwwRecordUpdate {
  context?: RecordWorkContext;
  vault: string;
  /** WWW-nnn. */
  id: string;
  status?: "open" | "resolved";
  resolution?: string;
  preventiveAction?: string;
  appliedAt?: string;
}
