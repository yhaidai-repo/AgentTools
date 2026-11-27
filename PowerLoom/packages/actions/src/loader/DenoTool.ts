import { execFile, type ExecFileException } from "node:child_process";
import { promisify } from "node:util";
import { scriptEnvironment } from "../scriptEnvironment";
import { MAX_COMMAND_OUTPUT_BYTES } from "./constants";
import { Deadline } from "./Deadline";
import type { BuildFailure } from "./models/BuildFailure";
import type { BuildStep } from "./models/BuildStep";

const execute = promisify(execFile);

export class DenoTool {
  constructor(
    private readonly denoPath: string,
    private readonly buildCache: string,
    /** How long one command may take. */
    readonly timeoutSeconds: number,
    private readonly deadline = new Deadline(Number.POSITIVE_INFINITY),
  ) {}

  /** The same tool, whose commands also end with the deadline. */
  within(deadline: Deadline): DenoTool {
    return new DenoTool(this.denoPath, this.buildCache, this.timeoutSeconds, deadline);
  }

  /** False once the load's deadline has passed. */
  get hasTimeLeft(): boolean {
    return this.deadline.remainingMilliseconds > 0;
  }

  /** The command's stdout, or why it failed. It gets none of PowerLoom's environment. */
  async run(args: string[], cwd: string, denoCache = this.buildCache): Promise<BuildStep<string>> {
    const stepMilliseconds = this.timeoutSeconds * 1000;
    const remaining = this.deadline.remainingMilliseconds;

    if (remaining === 0) {
      return this.outOfTime();
    }

    const running = execute(this.denoPath, args, {
      cwd,
      env: scriptEnvironment(denoCache),
      timeout: Math.min(stepMilliseconds, remaining),
      killSignal: "SIGKILL",
      maxBuffer: MAX_COMMAND_OUTPUT_BYTES,
    });

    // A script that reads its input must find it ended, not wait for it.
    running.child.stdin?.end();

    try {
      return { ok: true, value: (await running).stdout };
    } catch (error) {
      return this.failureOf(error as ExecFileException, remaining < stepMilliseconds);
    }
  }

  // Lasting only when the command itself failed or hung: not when Deno couldn't run it, or something else stopped it.
  private failureOf(error: ExecFileException, cutByDeadline: boolean): BuildFailure {
    if (error.code === "ENOENT") {
      return { ok: false, error: `Couldn't start Deno ("${this.denoPath}").`, lasting: false };
    }

    // The output limit also sets `killed`, and has a code of its own.
    const timedOut = error.killed === true && error.code !== "ERR_CHILD_PROCESS_STDIO_MAXBUFFER";

    if (!timedOut) {
      const exited = typeof error.code === "number" || error.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER";
      // Deno's own crash also exits with a code, and may pass another time.
      const crashed = error.stderr?.includes("Deno has panicked") === true;

      return { ok: false, error: error.stderr?.trim() || error.message, lasting: exited && !crashed };
    }

    if (cutByDeadline) {
      return this.outOfTime();
    }

    return { ok: false, error: `Deno didn't finish within ${this.timeoutSeconds} seconds.`, lasting: true };
  }

  private outOfTime(): BuildFailure {
    const error = `The load ran out of its ${this.deadline.seconds} seconds before this action was built: load the actions again to go on.`;

    return { ok: false, error, lasting: false };
  }
}
