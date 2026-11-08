/** A pipeline as its header shows it. */
export interface PipelineView {
  id: string;
  name: string;
  saved: boolean;
  dirty: boolean;
  busy: boolean;
  problems: string[];
  collapsed: boolean;
  /** How many agents the pipeline holds: a collapsed header says it, since the cards are hidden. */
  agentCount: number;
  runningExecutionId: string | null;
  /** One of its nodes is selected: the frame and the header's controls show as on hover. */
  selected: boolean;
}
