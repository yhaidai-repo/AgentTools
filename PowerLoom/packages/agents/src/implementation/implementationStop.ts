import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import type { WorkStop } from "../work/models/WorkStop";
import { isBlockingQuestion } from "../work/workStop";
import { PLANNING_TASK_TYPE } from "./implementationBlock";

// An implementation run that handed the plan back to planning, or asked a blocking question, builds no further: the next
// build starts from the new plan or the answer.
export const IMPLEMENTATION_STOP: WorkStop = {
  step: "execute-phase",
  endsWork: (task) => isBlockingQuestion(task) || isHandBackToPlanning(task),
  reason: "this run handed the plan back to planning or asked a blocking question, so nothing more is built. End with write_result: status complete after a hand-back to planning, blocked after a question.",
};

function isHandBackToPlanning(task: CreatedTask): boolean {
  return task.assignee === PLANNING_TASK_TYPE && task.handoff?.intent === "continue";
}
