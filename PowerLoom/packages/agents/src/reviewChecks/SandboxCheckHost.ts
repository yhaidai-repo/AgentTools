import type { RunSandboxHandle } from "../sandbox/RunSandboxHandle";
import type { CheckHost } from "./models/CheckHost";
import type { CommandOutcome } from "./models/CommandOutcome";
import { inSandboxLine, outcomeOfOutput } from "./sandboxLine";

/** The checks' host: commands run in the review's sandbox, in the folder of the head or the base tree. */
export class SandboxCheckHost implements CheckHost {
  constructor(private readonly handle: RunSandboxHandle, readonly folders: { head: string; base: string }) {}

  async run(command: string, folder: string, timeoutMs: number): Promise<CommandOutcome> {
    const answer = await this.handle.run({ command: inSandboxLine(command), cwd: folder, timeoutMs, plain: true });

    if (!answer.ok) {
      return { exitCode: null, timedOut: false, truncated: false, diagnostics: [], tail: answer.message };
    }

    return outcomeOfOutput(answer.value.output, answer.value.exitCode, answer.value.timedOut, answer.value.truncated);
  }
}
