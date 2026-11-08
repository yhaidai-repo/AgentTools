import type { ApprovalMode } from "@powerloom/core/src/models/ApprovalMode";

/** A pipeline as its header shows it. */
export interface PipelineView {
  id: string;
  name: string;
  approval: ApprovalMode;
  saved: boolean;
  dirty: boolean;
  busy: boolean;
  problems: string[];
  collapsed: boolean;
  runningExecutionId: string | null;
  /** One of its nodes is selected: the frame and the header's controls show as on hover. */
  selected: boolean;
}
