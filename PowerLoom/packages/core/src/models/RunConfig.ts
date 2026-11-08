import type { ApprovalMode } from "./ApprovalMode";

// What a run may create and what must be approved, stored on the task as `data.runConfig` (PowerLoom Flow, I2). Any
// caller can set it: the flow engine, task_create. A task without one gets the defaults, so its behaviour doesn't change.
export interface RunConfig {
  approval: ApprovalMode;
  /** The task types the run may create (hand_off, create_task), replacing the agent's own `canAssign`; null: the agent's own. A person can always be asked. */
  createTasks: string[] | null;
  /** The task types the run must hand off to itself (a flow node's required calls); the run is not done without them. */
  mustHandOff: string[];
}
