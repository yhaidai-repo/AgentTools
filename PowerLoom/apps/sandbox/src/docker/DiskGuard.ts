import type { DiskWatch } from "./DiskWatch";

const GUARD_EVERY_MS = 5_000;
// A measurement that has not answered by then is a measurement that failed: a sandbox whose process limit is full can leave an exec waiting, not failing.
const MEASURE_LIMIT_MS = 60_000;
const NOT_FOUND = 404;

/** Stops the whole sandbox when its disk passes the cap. Once a command has run in it (`watch`), the disk is measured every few seconds for as long as the sandbox lives,
 *  whether or not anything the runner tracks is still running: a process that detached, or one that took another name, writes all the same. Going over the cap stops the
 *  sandbox (`stopSandbox`, the container, through Docker, which needs no process inside it); so does a measurement that fails while the sandbox has been used, because
 *  a sandbox whose execs cannot run (the process limit is full) cannot be measured, and an unmeasured sandbox is taken as over. Only Docker's answer that the container
 *  is gone ends the watch. Measures one at a time. */
export class DiskGuard {
  private timer: NodeJS.Timeout | null = null;
  private measuring = false;
  private used = false;
  private stoppedAt = 0;
  private reason = "";

  constructor(
    private readonly disk: DiskWatch,
    private readonly stopSandbox: (reason: string) => Promise<void>,
    private readonly everyMs = GUARD_EVERY_MS,
    private readonly measureLimitMs = MEASURE_LIMIT_MS,
  ) {}

  /** Called when a command starts: from the first one on, the sandbox is watched. */
  watch(): void {
    this.used = true;
    this.timer ??= setInterval(() => void this.tick(), this.everyMs);
    this.timer.unref();
  }

  /** Back to watching after a removal that did not happen (the container could not be removed): only a sandbox that was watched before. */
  resume(): void {
    if (this.used) {
      this.watch();
    }
  }

  /** The sandbox is gone or being removed: nothing is left to watch. */
  unwatch(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Whether the guard stopped the sandbox since `time` (a Date.now() value). */
  stoppedSince(time: number): boolean {
    return this.stoppedAt >= time;
  }

  /** Why it did. */
  get stopReason(): string {
    return this.reason;
  }

  private async tick(): Promise<void> {
    if (this.measuring) {
      return;
    }

    this.measuring = true;

    try {
      await this.stopWhenOver();
    } finally {
      this.measuring = false;
    }
  }

  private async stopWhenOver(): Promise<void> {
    try {
      const room = await this.measuredInTime();

      if (!room.ok) {
        await this.stop(this.disk.overCapReason);
      }
    } catch (error) {
      await this.stopOrUnwatch(error);
    }
  }

  private measuredInTime(): ReturnType<DiskWatch["recheck"]> {
    let limit: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_resolve, reject) => {
      limit = setTimeout(() => reject(new Error(`the measurement took longer than ${this.measureLimitMs} ms`)), this.measureLimitMs);
    });

    return Promise.race([this.disk.recheck(), late]).finally(() => clearTimeout(limit));
  }

  private async stopOrUnwatch(error: unknown): Promise<void> {
    if ((error as { statusCode?: number }).statusCode === NOT_FOUND) {
      this.unwatch();

      return;
    }

    await this.stop(`the workspace could not be measured (${error instanceof Error ? error.message : String(error)}), which is taken as over the cap`);
  }

  private async stop(reason: string): Promise<void> {
    this.stoppedAt = Date.now();
    this.reason = reason;

    try {
      await this.stopSandbox(reason);
    } catch (error) {
      console.error("stopping a sandbox over its disk cap failed:", error);
    }
  }
}
