import type { ExecutionBlock } from "./ExecutionBlock";
import type { TaskOutsideFlow } from "./TaskOutsideFlow";

// What the Tasks page lists: one block per execution, and the tasks no flow touched (none under a flow or execution scope).
export interface TaskBlocks {
  executions: ExecutionBlock[];
  outside: TaskOutsideFlow[];
}
