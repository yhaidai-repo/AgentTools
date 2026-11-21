import { taskModelProblem } from "@powerloom/core";
import { gsdModelsProblem } from "../implementation/gsdModelsProblem";

/** Why a task can't run on the model its run would use (`provider` is the effective model's): its chosen model, or the GSD sub-agent models it sets. Null when it can. */
export function modelProblemOf(taskData: unknown, provider: string): string | null {
  return taskModelProblem(taskData) ?? gsdModelsProblem(taskData, provider);
}
