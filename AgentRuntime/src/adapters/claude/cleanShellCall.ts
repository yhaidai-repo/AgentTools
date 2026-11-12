import type { PreToolUseHookInput, SyncHookJSONOutput } from "@anthropic-ai/claude-agent-sdk";
import type { AgentShellEnv } from "../../shell/AgentShellEnv";

// The only shell tool a Claude run is granted (builtInTools).
const SHELL_TOOL = "Bash";

/** The hook's answer for a shell call the policy allowed: the call goes on with its command wrapped to run under the
 *  clean environment (AgentShellEnv). Null when the call isn't a shell command or the run has no shell environment. */
export function cleanShellCall(input: PreToolUseHookInput, shell: AgentShellEnv | null): SyncHookJSONOutput | null {
  const toolInput = (input.tool_input ?? {}) as Record<string, unknown>;

  if (!shell || input.tool_name !== SHELL_TOOL || typeof toolInput.command !== "string") {
    return null;
  }

  return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", updatedInput: { ...toolInput, command: shell.wrap(toolInput.command) } } };
}
