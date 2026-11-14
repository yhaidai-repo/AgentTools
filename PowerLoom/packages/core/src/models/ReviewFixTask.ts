// What `review.createFixTask` made: the fix task, the PBI it belongs to, the PR's source branch, the comments it lists and the open ones
// left out because an open fix task has them already (each with that task).
export interface ReviewFixTask {
  taskId: string;
  pbiId: number;
  branch: string;
  comments: string[];
  skipped: { commentId: string; taskId: string }[];
  message: string;
}
