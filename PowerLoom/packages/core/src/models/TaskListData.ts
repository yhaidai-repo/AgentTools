// The keys of a task's `data` the Tasks list reads: the flow node and round of a flow task, the flow a task was made for, whether it is a fact proposal, and whether it is a hand-off the Coordinator decides.
export interface TaskListData {
  flowNodeId?: string;
  flowRound?: number;
  forFlow?: string;
  /** The item is a fact proposal (core's isFactProposal): left out when it is not. */
  factProposal?: boolean;
  /** The item is a worker's hand-off question the flow's Coordinator decides (core's isCoordinatorHandOff): left out when it is not. */
  coordinatorHandOff?: boolean;
}
