import type { ExecutionBlock } from "./ExecutionBlock";
import type { TaskOutsideFlow } from "./TaskOutsideFlow";

// One item of the Tasks page's list: an execution's block, or a task no flow touched on a line of its own. The order
// fields read the same for both.
export type TasksPageEntry =
  | { kind: "execution"; key: string; waitsOnYou: boolean; running: boolean; lastChangeAt: string; block: ExecutionBlock }
  | { kind: "task"; key: string; waitsOnYou: boolean; running: boolean; lastChangeAt: string; task: TaskOutsideFlow };
