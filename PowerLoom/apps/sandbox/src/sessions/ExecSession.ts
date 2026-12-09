import { StringDecoder } from "node:string_decoder";
import type { SessionOutput } from "@powerloom/sandbox";
import type { TtyProcess } from "../models/TtyProcess";
import { OutputBuffer } from "./OutputBuffer";

const BUFFER_CHARS = 1024 * 1024;
// How often a yield checks whether the process has ended.
const POLL_MS = 100;

// One process in a terminal (exec_command): its output is buffered while nobody reads, and each read waits up to its
// yield for more, or less when the process exits.
export class ExecSession {
  private readonly output = new OutputBuffer(BUFFER_CHARS);
  private readonly decoder = new StringDecoder("utf8");
  // Set once the exit code is known, so a read never sees a process as ended without it.
  private ended = false;
  private finishing: Promise<void> | null = null;
  private exit: number | null = null;

  constructor(
    readonly id: string,
    readonly command: string,
    private readonly process: TtyProcess,
  ) {
    process.stream.on("data", (chunk: Buffer) => this.output.append(this.decoder.write(chunk)));
    process.stream.once("end", () => {
      this.output.append(this.decoder.end());
      void this.finish();
    });
    process.stream.once("close", () => void this.finish());
    process.stream.once("error", () => void this.finish());
  }

  get isRunning(): boolean {
    return !this.ended;
  }

  write(chars: string): void {
    if (chars.length > 0 && !this.ended) {
      this.process.stream.write(chars);
    }
  }

  /** Waits up to `yieldMs` (less when the process ends), then returns what came since the last read. */
  async read(yieldMs: number, maxChars: number): Promise<SessionOutput> {
    await this.waitForEnd(yieldMs);

    const { text, truncated } = this.output.read(maxChars);

    return { sessionId: this.id, output: text, truncated, running: !this.ended, exitCode: this.exit };
  }

  close(): void {
    this.process.stream.destroy();
  }

  private async waitForEnd(yieldMs: number): Promise<void> {
    const until = Date.now() + yieldMs;

    while (!this.ended && Date.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  }

  private finish(): Promise<void> {
    this.finishing ??= this.readExitCode();

    return this.finishing;
  }

  private async readExitCode(): Promise<void> {
    try {
      this.exit = await this.process.exitCode();
    } catch {
      this.exit = null;
    }

    this.ended = true;
  }
}
