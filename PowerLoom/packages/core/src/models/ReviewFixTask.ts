// What `review.createFixTask` made: the fix task, the PBI it belongs to, the PR's source branch, the comments and linked work items it lists and the open ones
// left out because an open fix task has them already (each with that task), and the ones that didn't fit the task's budget (they stay open,
// and the next fix task takes them).
export interface ReviewFixTask {
  taskId: string;
  pbiId: number;
  branch: string;
  comments: string[];
  workItems: number[];
  skipped: { id: string; taskId: string }[];
  leftOut: string[];
  message: string;
}
