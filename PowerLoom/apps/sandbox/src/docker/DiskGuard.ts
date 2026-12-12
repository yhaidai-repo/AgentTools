import type { DiskReading } from "../models/DiskReading";
import type { DiskWatch } from "./DiskWatch";

const GUARD_EVERY_MS = 5_000;
// A measurement that has not answered by then is a measurement that failed: a sandbox whose process limit is full can leave an exec waiting, not failing.
const MEASURE_LIMIT_MS = 60_000;
// One failed measurement can be a passing fault; a size unknown for longer than this means the cap is not being enforced.
const UNKNOWN_LIMIT_MS = 90_000;

/** Stops the whole sandbox when its disk passes the cap. Once a command has run in it (`watch`), the disk is measured every few seconds for as long as the sandbox lives,
 *  whether or not anything the runner tracks is still running: a process that detached, or one that took another name, writes all the same. Going over the cap stops the
 *  sandbox (`stopSandbox`, the container, through Docker, which needs no process inside it). A measurement that fails leaves the size unknown and the sandbox running;
 *  a size unknown for too long since the last good measurement stops it as well, because a sandbox whose execs cannot run (the process limit is full) could otherwise grow
 *  unbounded. A stop once decided is tried again at every tick until the sandbox is gone. Only Docker's answer that the container is gone ends the watch. Measures one at a
 *  time. */
export class DiskGuard {
  private timer: NodeJS.Timeout | null = null;
  private measuring = false;
  private pendingMeasurement: Promise<DiskReading> | null = null;
  private used = false;
  private stoppedAt = 0;
  private reason = "";
  private knownAt = 0;

  constructor(
    private readonly disk: DiskWatch,
    private readonly stopSandbox: (reason: string) => Promise<void>,
    private readonly everyMs = GUARD_EVERY_MS,
    private readonly measureLimitMs = MEASURE_LIMIT_MS,
    private readonly unknownLimitMs = UNKNOWN_LIMIT_MS,
  ) {}

  /** Called when a command starts: from the first one on, the sandbox is watched. */
  watch(): void {
    if (!this.used) {
      this.used = true;
      this.knownAt = Date.now();
    }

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
      await (this.reason ? this.stop(this.reason) : this.stopWhenOver());
    } finally {
      this.measuring = false;
    }
  }

  private async stopWhenOver(): Promise<void> {
    const reading = await this.measuredInTime();

    if (reading.kind === "gone") {
      this.unwatch();

      return;
    }

    if (reading.kind === "unknown") {
      await this.stopWhenUnknownTooLong(reading.reason);

      return;
    }

    this.knownAt = Date.now();

    if (reading.kind === "over") {
      await this.stop(reading.reason);
    }
  }

  // A measurement gets no longer than what is left of the time the size may stay unknown, and never less than one tick.
  private measuredInTime(): Promise<DiskReading> {
    const leftMs = this.knownAt + this.unknownLimitMs - Date.now();
    const waitMs = Math.max(this.everyMs, Math.min(this.measureLimitMs, leftMs));
    let limit: NodeJS.Timeout | undefined;
    const late = new Promise<DiskReading>((resolve) => {
      limit = setTimeout(() => resolve(this.disk.unknown(`the measurement took longer than ${waitMs} ms`)), waitMs);
    });

    return Promise.race([this.currentMeasurement(), late]).finally(() => clearTimeout(limit));
  }

  // A measurement that timed out keeps running in Docker: the next tick waits for it instead of starting another exec.
  private currentMeasurement(): Promise<DiskReading> {
    this.pendingMeasurement ??= this.disk.recheck().finally(() => {
      this.pendingMeasurement = null;
    });

    return this.pendingMeasurement;
  }

  private async stopWhenUnknownTooLong(why: string): Promise<void> {
    const unknownMs = Date.now() - this.knownAt;

    if (unknownMs >= this.unknownLimitMs) {
      await this.stop(`the workspace could not be measured for ${Math.round(unknownMs / 1000)} s (${why}), so its disk cap cannot be enforced`);
    }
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
