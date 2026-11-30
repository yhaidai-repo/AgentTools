import type { PickStep } from "./PickStep";
import type { StepName } from "./StepName";

/** What a Continue of an execution would do, as the window says it. */
export type RerunPlan =
  /** A failed, cancelled or running execution: these steps are reopened (none: it only resumes), and `following` start as their predecessors hand off. */
  | { kind: "stopped"; steps: StepName[]; following: StepName[] }
  /** A done execution: the person picks the steps. */
  | { kind: "pick"; steps: PickStep[] }
  /** The backend would refuse it: a step it needs was deleted. */
  | { kind: "refused"; reason: string };
