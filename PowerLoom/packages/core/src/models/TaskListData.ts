// The keys of a task's `data` the Tasks list reads: the flow node and round of a flow task, the flow a task was made for, and whether it is a fact proposal.
export interface TaskListData {
  flowNodeId?: string;
  flowRound?: number;
  forFlow?: string;
  /** The item is a fact proposal (core's isFactProposal): left out when it is not. */
  factProposal?: boolean;
}
