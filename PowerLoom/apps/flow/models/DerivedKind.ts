import type { FlowKind } from "@powerloom/core/src/models/FlowKind";

// A flow's kind as its cards say it, and its entry card (null for a fixed flow).
export interface DerivedKind {
  kind: FlowKind;
  entryId: string | null;
}
