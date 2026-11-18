import type { ExecutionBlock } from "./ExecutionBlock";
import type { TaskGroup } from "./TaskGroup";
import type { TaskOutsideFlow } from "./TaskOutsideFlow";

// One item of the Tasks page's list: an execution's block, or a task no flow touched on a line of its own, with the group
// the All tab lists it under.
export type TasksPageEntry =
  | { kind: "execution"; key: string; group: TaskGroup; block: ExecutionBlock }
  | { kind: "task"; key: string; group: TaskGroup; task: TaskOutsideFlow };
