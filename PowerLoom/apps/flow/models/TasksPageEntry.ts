import type { ExecutionBlock } from "./ExecutionBlock";
import type { TaskOutsideFlow } from "./TaskOutsideFlow";

// One item of the Tasks page's list: an execution's block, or a task no flow touched on a line of its own.
export type TasksPageEntry =
  | { kind: "execution"; key: string; block: ExecutionBlock }
  | { kind: "task"; key: string; task: TaskOutsideFlow };
