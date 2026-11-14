import type { DiskWatch } from "./DiskWatch";

const GUARD_EVERY_MS = 5_000;

/** Stops what runs when the disk passes its cap. While anything runs (`isBusy`: a one-shot command, a terminal session, a background process), the disk is measured every few
 *  seconds once `watch` was called, and the first measurement over the cap runs `stopAll`; `stoppedSince` says whether that happened while a command was running. The timer
 *  stops itself when nothing runs, and measures one at a time. */
export class DiskGuard {
  private timer: NodeJS.Timeout | null = null;
  private measuring = false;
  private stoppedAt = 0;

  constructor(
    private readonly disk: DiskWatch,
    private readonly stopAll: () => Promise<void>,
    private readonly isBusy: () => boolean,
    private readonly everyMs = GUARD_EVERY_MS,
  ) {}

  /** Called when something starts running. */
  watch(): void {
    this.timer ??= setInterval(() => void this.tick(), this.everyMs);
    this.timer.unref();
  }

  /** Whether the guard stopped commands since `time` (a Date.now() value). */
  stoppedSince(time: number): boolean {
    return this.stoppedAt >= time;
  }

  private async tick(): Promise<void> {
    if (!this.isBusy()) {
      this.unwatch();

      return;
    }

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

  private unwatch(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async stopWhenOver(): Promise<void> {
    if ((await this.disk.recheck()).ok) {
      return;
    }

    this.stoppedAt = Date.now();
    await this.stopAll();
  }
}
