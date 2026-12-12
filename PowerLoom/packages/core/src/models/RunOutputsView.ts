import type { localItem } from "@powerloom/db";
import type { RunOutputsPbi } from "./RunOutputsPbi";

// What a run made: its PBI, the refinement version it wrote, the items it created, the outputs that are no item (the
// notes the tech-writer wrote) and how many browser recording files it listed (they show in the Recordings panel).
export interface RunOutputsView {
  pbi: RunOutputsPbi | null;
  refinementVersion: number | null;
  items: (typeof localItem.$inferSelect)[];
  notes: string[];
  recordingFiles: number;
}
