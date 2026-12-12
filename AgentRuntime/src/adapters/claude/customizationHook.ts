import type { PreToolUseHookInput, SyncHookJSONOutput } from "@anthropic-ai/claude-agent-sdk";
import type { CustomizationLook } from "../../models/CustomizationLook";
import type { ShellHost } from "../../models/ShellHost";

// The tools that start something a `.claude` folder defines: a skill or custom command (its `hooks:` and `!command` lines run in the
// runner, with the CLI's environment) and a sub-agent (its own `hooks:`).
const CUSTOMIZATION_TOOLS = ["Skill", "Agent", "Task"];
const SHOWN = 5;
const CLIPPED_LINE_CHARS = 100;

/** The denial for a Skill or Agent call while a `.claude`, `.codex` or `.agents` folder exists below the worktree's root or in the run's git dir, or while a process
 *  of an earlier shell call still runs (it could write one right after the look). Defence in depth, not a proof of completeness: the real guard is that the CLI loads
 *  no project scope at all (settingSources is empty and GSD comes as extensions the runner owns), so a folder the agent writes is never read as a skill. The look is
 *  one command made at every call and never remembered; it names no symbolic link's target except the run's git dir, the one writable place besides the worktree that
 *  the runner sees at the same path. Null when the call is no such tool, the host cannot say, or there is nothing to deny on. */
export async function nestedCustomizationDenial(input: PreToolUseHookInput, host: ShellHost | null | undefined): Promise<SyncHookJSONOutput | null> {
  if (!host?.customizationLook || !CUSTOMIZATION_TOOLS.includes(input.tool_name)) {
    return null;
  }

  const look = await host.customizationLook().catch((): CustomizationLook => ({ folders: ["(the check failed: the sandbox did not answer)"], processes: [] }));

  if (look.folders.length > 0) {
    return denied(`${input.tool_name} was blocked: a .claude, .codex or .agents folder exists below the worktree's root or in the run's git dir (${shown(look.folders)}). Skills, agents, commands and hooks are taken only from the top-level .claude, which the runner prepared; remove the nested folder (rm -r) and call again. A folder the repo tracks unchanged is allowed; this one differs from the start commit.`);
  }

  return look.processes.length > 0 ? denied(`${input.tool_name} was blocked: a process of an earlier shell command is still running in the sandbox (${shown(look.processes)}). It could write a skill or agent folder right after this check, so none starts while it runs: end it (kill <pid>; for a background process, stop its group with kill -- -$(cat /workspace/.out/bg-<n>.pgid)) or wait for it to finish, and call again.`) : null;
}

function shown(lines: string[]): string {
  return lines.slice(0, SHOWN).map((line) => (line.length > CLIPPED_LINE_CHARS ? `${line.slice(0, CLIPPED_LINE_CHARS)}…` : line)).join("; ");
}

function denied(reason: string): SyncHookJSONOutput {
  return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } };
}
