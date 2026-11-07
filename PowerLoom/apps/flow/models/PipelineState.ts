import type { ApprovalMode } from "@powerloom/core/src/models/ApprovalMode";
import type { PipelineFrame } from "./PipelineFrame";
import type { SavedSnapshot } from "./SavedSnapshot";

/** What the workspace keeps about one pipeline besides its nodes: the name being typed, what was last saved and the last answer. */
export interface PipelineState {
  name: string;
  /** Whether a person approves before what follows a step starts; saved with the flow. */
  approval: ApprovalMode;
  /** Null for a pipeline never saved. */
  saved: SavedSnapshot | null;
  version: number | null;
  savedAt: string | null;
  problems: string[];
  busy: boolean;
  frame: PipelineFrame;
}
