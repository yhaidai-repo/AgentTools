import { actionToolName } from "../actionToolName";

export const USER_ACTION_TOOL_PREFIX = "custom";

/**
 * A user action's tool name. The prefix keeps it clear of every other tool: the loader refuses a built-in's name, but a
 * run's own tools (open_repo, write_result, …) are tools without an action.
 */
export function userActionToolName(actionName: string): string {
  return `${USER_ACTION_TOOL_PREFIX}_${actionToolName(actionName)}`;
}
