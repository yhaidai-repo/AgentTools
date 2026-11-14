import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";
import { RUNNER_GIT_CONFIG } from "../shell/runnerGitConfig";
import type { ImportLimits } from "../models/ImportLimits";
import { RunImportRefusedError } from "../models/RunImportRefusedError";

/** Counts the new objects of `base..tip` and adds up their unpacked sizes while they stream by (`rev-list --objects` into `cat-file --batch-check`), and stops
 *  at the first limit passed. `done` ends when both git processes have. */
export class ObjectTally {
  readonly done: Promise<void>;
  private objects = 0;
  private bytes = 0;
  private failure: Error | null = null;
  private readonly lister: ChildProcessWithoutNullStreams;
  private readonly sizer: ChildProcessWithoutNullStreams;

  constructor(commonDir: string, base: string, tip: string, private readonly limits: ImportLimits) {
    const arguments_ = ["--git-dir", commonDir, ...RUNNER_GIT_CONFIG.flatMap((setting) => ["-c", setting])];
    const env = { ...process.env, GIT_NO_LAZY_FETCH: "1", GIT_NO_REPLACE_OBJECTS: "1", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", GIT_TERMINAL_PROMPT: "0" };

    this.lister = spawn("git", [...arguments_, "rev-list", "--objects", `${base}..${tip}`], { env });
    this.sizer = spawn("git", [...arguments_, "cat-file", "--batch-check=%(objectsize)"], { env });
    this.sizer.stdin.on("error", () => undefined);
    createInterface({ input: this.lister.stdout }).on("line", (line) => this.onObject(line));
    createInterface({ input: this.sizer.stdout }).on("line", (line) => this.onSize(line));
    this.lister.on("close", (code) => this.onListEnd(code));
    this.done = new Promise((resolve, reject) => this.sizer.on("close", (code) => this.onSizerEnd(code, resolve, reject)));
  }

  stop(error: Error): void {
    this.failure ??= error;
    this.lister.kill();
    this.sizer.kill();
  }

  private onObject(line: string): void {
    this.objects++;

    if (this.objects > this.limits.objects) {
      this.stop(new RunImportRefusedError(`The run's branch brings more than ${this.limits.objects} new objects: it is not taken.`));

      return;
    }

    this.sizer.stdin.write(`${line.split(" ")[0]}\n`);
  }

  private onSize(line: string): void {
    const size = Number(line);

    if (!Number.isFinite(size)) {
      this.stop(new RunImportRefusedError("An object of the run's branch is missing: it is not taken."));

      return;
    }

    this.bytes += size;

    if (this.bytes > this.limits.bytes) {
      this.stop(new RunImportRefusedError(`The run's branch brings more than ${this.limits.bytes} bytes of new objects once unpacked: it is not taken.`));
    }
  }

  private onListEnd(code: number | null): void {
    if (code !== 0 && this.failure === null) {
      this.failure = new Error("Listing the run's new objects failed: the branch is not taken.");
    }

    this.sizer.stdin.end();
  }

  private onSizerEnd(code: number | null, resolve: () => void, reject: (error: Error) => void): void {
    if (this.failure !== null) {
      reject(this.failure);

      return;
    }

    if (code !== 0) {
      reject(new Error("Measuring the run's new objects failed: the branch is not taken."));

      return;
    }

    resolve();
  }
}
