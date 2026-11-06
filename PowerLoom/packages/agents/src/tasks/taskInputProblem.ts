import type { localItem } from "@powerloom/db";
import type { TaskContext } from "../models/TaskContext";
import { grantedWriters } from "../toolset/AgentToolset";

// Why the agent's granted writers can't work on the task at all (a demonstration without its input block), or null.
export function taskInputProblem(context: TaskContext, task: typeof localItem.$inferSelect): string | null {
  return grantedWriters(context, task).map((writer) => writer.inputProblem?.(task) ?? null).find((problem) => problem !== null) ?? null;
}
