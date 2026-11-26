import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { once } from "node:events";
import { linesOf } from "@powerloom/action-sdk/protocol";
import { CappedText } from "./CappedText";
import { MAX_STDERR_BYTES, MAX_STDOUT_BYTES } from "./limits";
import { scriptEnvironment } from "./scriptEnvironment";
import type { ScriptFolder } from "./models/ScriptFolder";

export class ScriptProcess {
  readonly stderr = new CappedText(MAX_STDERR_BYTES);
  private readonly closed: Promise<void>;
  private received = 0;

  private constructor(private readonly child: ChildProcessWithoutNullStreams) {
    this.closed = new Promise((resolve) => child.once("close", () => resolve()));
    child.stderr.on("data", (chunk: Buffer) => this.stderr.add(chunk));
    // Writing to a script that already ended fails; how it ended shows on its outputs.
    child.stdin.on("error", () => {});
  }

  /** Rejects when Deno can't be started. */
  static async start(denoPath: string, args: string[], folder: ScriptFolder): Promise<ScriptProcess> {
    const child = spawn(denoPath, args, { cwd: folder.work, env: scriptEnvironment(folder.denoCache) });
    const started = new ScriptProcess(child);

    await once(child, "spawn");

    return started;
  }

  get outputTooLarge(): boolean {
    return this.received > MAX_STDOUT_BYTES;
  }

  send(message: object): void {
    if (this.child.stdin.writable) {
      this.child.stdin.write(`${JSON.stringify(message)}\n`);
    }
  }

  lines(): AsyncGenerator<string> {
    return linesOf(this.limitedOutput());
  }

  async stop(): Promise<void> {
    this.child.kill("SIGKILL");
    // Unread output would keep the "close" event from ever coming.
    this.child.stdout.destroy();

    await this.closed;
  }

  private async *limitedOutput(): AsyncGenerator<Buffer> {
    const chunks: AsyncIterator<Buffer> = this.child.stdout[Symbol.asyncIterator]();
    let next = await chunks.next();

    while (!next.done && this.countOutput(next.value)) {
      yield next.value;

      next = await chunks.next();
    }
  }

  private countOutput(chunk: Buffer): boolean {
    this.received += chunk.length;

    return !this.outputTooLarge;
  }
}
