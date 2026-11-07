/** A pipeline as its header shows it. */
export interface PipelineView {
  id: string;
  name: string;
  saved: boolean;
  version: number | null;
  savedAt: string | null;
  dirty: boolean;
  busy: boolean;
  problems: string[];
  collapsed: boolean;
  runningExecutionId: string | null;
}
