// The keys of a task's `data` the Tasks list reads: the flow node and round of a flow task, and the flow a task was made for.
export interface TaskListData {
  flowNodeId?: string;
  flowRound?: number;
  forFlow?: string;
}
