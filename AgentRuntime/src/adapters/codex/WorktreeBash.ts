import { randomUUID } from "node:crypto";
import type { ShellHost } from "../../models/ShellHost";
import type { ShellRoute } from "../../models/ShellRoute";
import type { ShellRouted } from "../../models/ShellRouted";
import type { ToolResult } from "../../models/ToolResult";
import { NO_HOST_REASON } from "../../shell/noHostReason";
import type { BashCall } from "./models/BashCall";

/** The Bash tool of a Codex run: every command goes to the run's shell host (its sandbox), like a Claude run's, and the shell keeps its folder from one call
 *  to the next as the Claude tool does. A run without a host has no shell; a host that fails refuses the call. Nothing here starts a process. */
export class WorktreeBash {
  private folder: string;

  constructor(root: string, private readonly host: ShellHost | null, private readonly route: ShellRoute | null, private readonly signal: AbortSignal) {
    this.folder = root;
  }

  /** The result of a build or test the host's route runs in its own way; null when the command is not one (it goes through the policy to the host). */
  async routed(call: BashCall): Promise<ToolResult | null> {
    if (!this.route) {
      return null;
    }

    try {
      const answer = await this.route.run(call.command, this.folder, call.timeoutMs);

      return answer ? this.reply(answer) : null;
    } catch (error) {
      return { text: `Bash was blocked: the command could not run where the host routes it (${(error as Error).message}).`, isError: true };
    }
  }

  /** The command, run by the host. */
  async run(call: BashCall): Promise<ToolResult> {
    if (!this.host) {
      return { text: NO_HOST_REASON, isError: true };
    }

    try {
      const answer = await this.host.run({ command: call.command, cwd: this.folder, timeoutMs: call.timeoutMs, callId: randomUUID(), background: call.background, signal: this.signal });

      return this.reply(answer);
    } catch (error) {
      return { text: `Bash was blocked: the command could not run in the run's sandbox (${(error as Error).message}).`, isError: true };
    }
  }

  private reply(answer: ShellRouted): ToolResult {
    this.folder = answer.folder ?? this.folder;

    return { text: answer.exitCode === 0 ? answer.output : `${answer.output}\n[exit code ${answer.exitCode}]`.trim(), isError: answer.exitCode !== 0 };
  }
}
