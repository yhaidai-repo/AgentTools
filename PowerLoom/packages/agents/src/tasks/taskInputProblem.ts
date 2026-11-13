import type { localItem } from "@powerloom/db";
import type { TaskContext } from "../models/TaskContext";
import { grantedWriters } from "../toolset/AgentToolset";

// Why the agent's granted writers can't work on the task at all (a demonstration without its input block, an implementation
// without a reviewed plan), or null. The writers are asked in turn; the first problem is the answer.
export async function taskInputProblem(context: TaskContext, task: typeof localItem.$inferSelect): Promise<string | null> {
  for (const writer of grantedWriters(context, task)) {
    const problem = await writer.inputProblem?.(task);

    if (problem) {
      return problem;
    }
  }

  return null;
}
