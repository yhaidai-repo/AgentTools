import type { ApprovalMode } from "./ApprovalMode";

/** Where a flow task stands in its loop: the round it belongs to of at most `max`; `decider` is the agent whose call back into the loop's first node starts another round (in the last round it can only hand on or stop). */
export interface RunConfigLoop {
  round: number;
  max: number;
  decider: boolean;
}

// What a run may create and what must be approved, stored on the task as `data.runConfig` (PowerLoom Flow, I2). Any
// caller can set it: the flow engine, task_create. A task without one gets the defaults, so its behaviour doesn't change.
export interface RunConfig {
  approval: ApprovalMode;
  /** The task types the run may create (hand_off, task_create), replacing the agent's own `canAssign`; null: the agent's own. A person can always be asked. */
  createTasks: string[] | null;
  /** The task types the run must hand off to itself (a flow node's required calls); the run is not done without them. */
  mustHandOff: string[];
  /** Set for a task of a flow's loop only (the flow engine sets it). */
  loop?: RunConfigLoop;
}
