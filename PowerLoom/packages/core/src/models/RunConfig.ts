import type { ApprovalMode } from "./ApprovalMode";
import type { NextStep } from "./NextStep";

// What a run may create and what must be approved, stored on the task as `data.runConfig` (PowerLoom Flow, I2). Any
// caller can set it: the flow engine, task_create. A task without one gets the defaults, so its behaviour doesn't change.
export interface RunConfig {
  approval: ApprovalMode;
  /** The task types the run may create (hand_off, create_task); null: the agent's own `canAssign`. A person can always be asked. */
  createTasks: string[] | null;
  nextStep: NextStep;
}
