import type { RecordWorkContext } from "@powerloom/vault";
// Closes an open register record (KI, OQ, WWW or FACT) a chat settled with the user.
export interface RecordClosingInput {
  context?: RecordWorkContext;
  path: string;
  id: string;
  status: "fixed" | "resolved" | "duplicate" | "retired";
  duplicateOf: { path: string; id: string } | null;
  decision: string;
  decidedBy: string;
}
