import { randomUUID } from "node:crypto";
import type { SandboxClient } from "@powerloom/sandbox";
import { isGone } from "../sandbox/RunSandboxHandle";
import type { CheckHost } from "./models/CheckHost";
import type { CommandOutcome } from "./models/CommandOutcome";
import { inSandboxLine, outcomeOfOutput } from "./sandboxLine";

const LOST = "the sandbox is gone (it expired or was removed), so the check was not run";

/**
 * The checks' host: commands run in the review's sandbox, in the folder of the head or the base tree. Calls go to that one sandbox by its id, never through the run's handle:
 * a handle opens a new, empty sandbox when the service lost the first, and a check must not run on a tree-less one.
 */
export class SandboxCheckHost implements CheckHost {
  constructor(
    private readonly client: SandboxClient,
    private readonly sandboxId: string,
    readonly folders: { head: string; base: string },
    private readonly copiesIn: Record<string, () => Promise<string | null>>,
  ) {}

  async run(command: string, folder: string, timeoutMs: number): Promise<CommandOutcome> {
    const marker = `@@check-exit-${randomUUID()}`;
    const answer = await this.client.run(this.sandboxId, { command: inSandboxLine(command, marker), cwd: folder, timeoutMs, plain: true });

    if (!answer.ok) {
      return { exitCode: null, timedOut: false, truncated: false, diagnostics: [], tail: isGone(answer.message) ? LOST : answer.message };
    }

    return outcomeOfOutput(answer.value.output, answer.value.exitCode, answer.value.timedOut, answer.value.truncated, marker);
  }

  refresh(folder: string): Promise<string | null> {
    return this.copiesIn[folder]();
  }
}
