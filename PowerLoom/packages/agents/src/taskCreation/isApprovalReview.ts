import type { CreatedTask } from "./models/CreatedTask";
import { USER } from "./taskTargets";

/** A review handed to a person that what depends on it waits for (a hand-off with gate approve). */
export function isApprovalReview(task: CreatedTask): boolean {
  return task.assignee === USER && task.handoff?.intent === "review" && task.handoff.gate === "approve";
}
