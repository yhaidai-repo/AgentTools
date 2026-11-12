import type { PreToolUseHookInput, SyncHookJSONOutput } from "@anthropic-ai/claude-agent-sdk";
import type { ShellHost } from "../../models/ShellHost";
import { replayCommand } from "./shellRouteReplay";

// The only shell tool a Claude run is granted (builtInTools).
const SHELL_TOOL = "Bash";

export const NO_HOST_REASON = "Bash was blocked: this run's shell runs in its sandbox, and no sandbox is reachable (the sandbox service is off or does not answer). The runner's own shell is not used.";

/** True for a shell call. */
export function isShellCall(input: PreToolUseHookInput): boolean {
  return input.tool_name === SHELL_TOOL;
}

/** The hook's answer for a shell call the policy allowed: the host runs the command, and the call goes on with a command that
 *  replays the result, so the agent gets an ordinary shell result. A host that fails denies the call: it never falls back to the
 *  runner's shell. A call for a background process comes back as a foreground one that says how to read and stop the process. */
export async function hostedShellCall(input: PreToolUseHookInput, host: ShellHost, signal: AbortSignal): Promise<SyncHookJSONOutput> {
  const toolInput = (input.tool_input ?? {}) as Record<string, unknown>;

  try {
    const ran = await host.run({ command: String(toolInput.command ?? ""), cwd: input.cwd, timeoutMs: timeoutOf(toolInput), callId: input.tool_use_id, background: toolInput.run_in_background === true, signal });

    return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", updatedInput: { ...toolInput, command: replayCommand(input.tool_use_id, ran), run_in_background: false } } };
  } catch (error) {
    return denied(`${SHELL_TOOL} was blocked: the command could not run in the run's sandbox (${(error as Error).message}).`);
  }
}

/** The denial for a shell call when the run has no host and may not use the runner's own shell. */
export function noHostDenial(): SyncHookJSONOutput {
  return denied(NO_HOST_REASON);
}

function denied(reason: string): SyncHookJSONOutput {
  return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } };
}

function timeoutOf(toolInput: Record<string, unknown>): number | null {
  return typeof toolInput.timeout === "number" && toolInput.timeout > 0 ? toolInput.timeout : null;
}
