import type { PreToolUseHookInput, SyncHookJSONOutput } from "@anthropic-ai/claude-agent-sdk";
import type { ShellHost } from "../../models/ShellHost";

// The tools that start something a `.claude` folder defines: a skill or custom command (its `hooks:` and `!command` lines run in the
// runner, with the CLI's environment) and a sub-agent (its own `hooks:`).
const CUSTOMIZATION_TOOLS = ["Skill", "Agent", "Task"];
const SHOWN_FOLDERS = 5;

/** The denial for a Skill or Agent call while a `.claude` folder exists below the worktree's root. The CLI finds skills, agents, commands
 *  and hooks in nested `.claude` folders as the agent works in a subfolder, and the agent can write them from its sandbox; only the
 *  top-level `.claude` (read-only, root's) is the runner's. Null when the call is no such tool, the host cannot say, or there is none. */
export async function nestedCustomizationDenial(input: PreToolUseHookInput, host: ShellHost | null | undefined): Promise<SyncHookJSONOutput | null> {
  if (!host?.nestedCustomizations || !CUSTOMIZATION_TOOLS.includes(input.tool_name)) {
    return null;
  }

  const folders = await host.nestedCustomizations().catch(() => ["(the check failed: the sandbox did not answer)"]);

  if (folders.length === 0) {
    return null;
  }

  const shown = folders.slice(0, SHOWN_FOLDERS).join(", ");

  return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `${input.tool_name} was blocked: a .claude folder exists below the worktree's root (${shown}). Skills, agents, commands and hooks are taken only from the top-level .claude, which the runner prepared; remove the nested folder (rm -r) and call again.` } };
}
