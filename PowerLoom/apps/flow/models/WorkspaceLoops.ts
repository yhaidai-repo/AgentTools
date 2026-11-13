import type { LoopChip } from "./LoopChip";

/** What the loops of the open pipelines give the canvas, found once per change: the chips to draw and the calls that close a loop. */
export interface WorkspaceLoops {
  /** One per loop of an expanded pipeline whose calls pass the loop rules. */
  chips: LoopChip[];
  /** The canvas ids of every call that closes a loop, in any pipeline (a collapsed one too). */
  closingEdgeIds: ReadonlySet<string>;
}
