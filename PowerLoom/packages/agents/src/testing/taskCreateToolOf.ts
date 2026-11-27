import type { ToolDefinition } from "@agenttools/runtime";
import { createTaskAction, type ActionContext } from "@powerloom/core";
import { stagedActionToolOf } from "../actionTool";
import { stagedTaskCreation } from "../taskCreation/stagedTaskCreation";

/** The run's task_create as its toolset makes it, noting into the tasks it is given. */
export function taskCreateToolOf(...given: Parameters<typeof stagedTaskCreation>): ToolDefinition<any> {
  return stagedActionToolOf(createTaskAction, {} as ActionContext, stagedTaskCreation(...given));
}
