import { runModelSchema, unlistedModelProblem, type RunModel } from "@powerloom/core";
import { z } from "zod";
import type { CreatedTask } from "./models/CreatedTask";
import type { TaskCommitContext } from "./models/TaskCommitContext";

/** The model fields task_create and hand_off share: a coordinator sets the child's model by the work's complexity, or leaves them out to inherit. */
export const runModelInput = {
  model: z.string().nullable().default(null).describe("The child's model, one of the catalog's ids, picked from how complex its work is (a cheaper model for simple, mechanical work, the strongest for hard work), as your skill or prompt says. Leave it out (null) to inherit; your choice stays with this child"),
  model_effort: runModelSchema.shape.effort.nullable().default(null).describe("With model: the child's reasoning effort; leave it out for the default"),
};

type ModelInput = { model?: string | null; model_effort?: RunModel["effort"] | null };

/** The model a child is created with: what the creator chose, else none (the parent's is inherited at commit). Replayed calls recorded before the fields existed lack them. */
export function chosenRunModel(input: ModelInput): RunModel | null {
  if (!input.model) {
    return null;
  }

  return input.model_effort ? { model: input.model, effort: input.model_effort } : { model: input.model };
}

/** Why the creator's choice is refused: a model the catalog doesn't list (the message names the valid ones), or an effort without a model. */
export function runModelProblems(input: ModelInput): string[] {
  if (!input.model) {
    return input.model_effort ? ["model_effort belongs to a model: set model with it"] : [];
  }

  const problem = unlistedModelProblem(input.model);

  return problem ? [problem] : [];
}

/** The `runModel` data of a task a flow places as a node's: only its creator's choice. What it inherits comes from the execution's target (flowSpecOf), so one choice stays with the child it was made for. */
export function explicitRunModelData(task: Pick<CreatedTask, "runModel">): { runModel?: RunModel } {
  return task.runModel ? { runModel: task.runModel } : {};
}

/** The child's `runModel` data: its creator's choice, else the model of the task that creates it; none when neither has one. */
export function runModelData(context: Pick<TaskCommitContext, "runModel">, task: Pick<CreatedTask, "runModel">): { runModel?: RunModel } {
  const chosen = task.runModel ?? context.runModel ?? null;

  return chosen ? { runModel: chosen } : {};
}
