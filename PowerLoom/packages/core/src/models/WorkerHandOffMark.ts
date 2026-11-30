// What marks a question as a worker's hand-off to another node of an orchestrated flow, held for the Coordinator's yes, under
// `data.workerHandOff` (user decision 2026-11-30). A worker's hand_off or task_create for a node its own edges lead to writes this question
// instead of the next worker's task; approving it, as the Coordinator on Auto or a person on Ask, writes that task with the hand-off's
// package. Only the runner's code writes it (no agent tool takes data keys), and it is written open and unanswered.
export interface WorkerHandOffMark {
  executionId: string;
  /** The worker task that handed on, and its node. */
  fromTaskId: string;
  fromNodeId: string;
  /** The node the hand-off is for, its agent and its task kind. */
  toNodeId: string;
  toAgent: string;
  toKind: string;
  /** The run that made the hand-off: it is the one the written task and its hand-off row are credited to. */
  runId: number;
  /** The task as the hand-off would have written it (PowerLoom's ItemSpec), written once the hand-off is approved. */
  item: object;
}
