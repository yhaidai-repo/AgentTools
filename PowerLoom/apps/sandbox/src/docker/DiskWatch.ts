import type { DiskPart } from "../models/DiskPart";
import type { DiskReading } from "../models/DiskReading";
import type { Outcome } from "../models/Outcome";
import { errorText, isNotFound } from "../sqllocal/dockerErrors";
import type { ContainerExec } from "./ContainerExec";
import { DELETED_OPEN_SCRIPT, deletedOpenBytes } from "./deletedOpenFiles";

// Docker Desktop's volumes have no size quota, so the workspace (and the run's worktree and its git dir) is measured instead: at most once a minute between commands
// (du on a big tree takes seconds), and once over the cap every new command is refused. DiskGuard measures (`recheck`) for as long as the sandbox lives, and
// stops the whole sandbox when the cap is passed or the size stays unknown too long. What cannot be bounded this way is bounded outright: see sandboxContainerOptions.
const MEASURE_EVERY_MS = 60_000;
const MEASURE_DEADLINE_MS = 120_000;
const BYTES_PER_MB = 1024 * 1024;
// du prints this for a folder or file it may not read (a file written through a handle into a folder made chmod 000): the bytes there are hidden, which counts as over the cap
// at once. A root exec would not see them either: the container drops every capability.
// Only in the folders the sandbox user owns (the workspace): the run's mounted worktree and git dir may hold a folder of the runner's, or a mode-700 one, that a normal build meets.
const UNREADABLE = /Permission denied/;

export class DiskWatch {
  private lastKnown: DiskReading = { kind: "within" };
  private measuredAt = 0;
  private unknownInRow = 0;
  private lastMeasuredMb: number | null = null;
  private lastMeasureMs = 0;

  constructor(
    private readonly exec: ContainerExec,
    readonly capMb: number,
    private readonly folders: readonly string[],
    private readonly mountedFolders: readonly string[] = [],
  ) {}

  /** The megabytes of the last measurement that gave a size; null when the last one gave none. */
  get lastMegabytes(): number | null {
    return this.lastMeasuredMb;
  }

  /** How long the last measurement took, in milliseconds. */
  get lastDurationMs(): number {
    return this.lastMeasureMs;
  }

  /** Whether a command may run, measured when the last known size is old. An unknown size refuses nothing: the last known one decides. */
  async check(): Promise<Outcome<null>> {
    await this.measureWhenDue();

    return this.verdict();
  }

  /** Like `check`, but measures now, whenever the last measurement was. */
  async checkNow(): Promise<Outcome<null>> {
    await this.measure();

    return this.verdict();
  }

  /** Measures now and says what it found. */
  recheck(): Promise<DiskReading> {
    return this.measure();
  }

  /** Records a measurement that gave no size; warns for the first of a stretch only. */
  unknown(reason: string): DiskReading {
    if (this.unknownInRow++ === 0) {
      console.warn("the workspace size is unknown, measuring again:", reason);
    }

    return { kind: "unknown", reason };
  }

  private verdict(): Outcome<null> {
    return this.lastKnown.kind === "over" ? { ok: false, reason: `Not run: ${this.lastKnown.reason}, and a sandbox over its cap is stopped, with everything in it` } : { ok: true, value: null };
  }

  private async measureWhenDue(): Promise<void> {
    if (Date.now() - this.measuredAt >= MEASURE_EVERY_MS) {
      await this.measure();
    }
  }

  private async measure(): Promise<DiskReading> {
    const startedAt = Date.now();

    try {
      const parts = await this.measureParts();

      this.lastMeasureMs = Date.now() - startedAt;

      return this.record(this.readingOf(parts), this.totalMegabytes(parts));
    } catch (error) {
      if (!isNotFound(error)) {
        throw error;
      }

      return { kind: "gone" };
    }
  }

  private totalMegabytes(parts: DiskPart[]): number {
    return parts.reduce((total, part) => total + part.megabytes, 0);
  }

  private readingOf(parts: DiskPart[]): DiskReading {
    const totalMb = this.totalMegabytes(parts);

    // A partial total is a lower bound: over the cap it is proof enough.
    if (totalMb > this.capMb) {
      return { kind: "over", reason: `the workspace uses ${totalMb} MB, over its ${this.capMb} MB cap` };
    }

    const hidden = parts.find((part) => part.hidden !== null)?.hidden;

    if (hidden) {
      return { kind: "over", reason: `the workspace hides data from its disk measurement (${hidden}), which is taken as over its ${this.capMb} MB cap` };
    }

    const unseen = parts.find((part) => part.unseen !== null)?.unseen;

    return unseen ? { kind: "unknown", reason: unseen } : { kind: "within" };
  }

  private record(reading: DiskReading, megabytes: number): DiskReading {
    this.lastMeasuredMb = reading.kind === "unknown" ? null : megabytes;

    if (reading.kind === "unknown") {
      return this.unknown(reading.reason);
    }

    this.endUnknownStretch();
    this.lastKnown = reading;
    this.measuredAt = Date.now();

    return reading;
  }

  private endUnknownStretch(): void {
    if (this.unknownInRow > 0) {
      console.log(`the workspace was measured again after ${this.unknownInRow} unknowns`);
    }

    this.unknownInRow = 0;
  }

  private async measureParts(): Promise<DiskPart[]> {
    const listed = await this.attempt(() => this.measureListed(this.folders, true));
    const mounted = this.mountedFolders.length > 0 ? [await this.attempt(() => this.measureListed(this.mountedFolders, false))] : [];
    const deletedOpen = await this.attempt(() => this.measureDeletedOpen());

    return [listed, ...mounted, deletedOpen];
  }

  // An exec that fails leaves its part unseen, and the other parts still count; a container that is gone ends the whole measurement.
  private async attempt(measuring: () => Promise<DiskPart>): Promise<DiskPart> {
    try {
      return await measuring();
    } catch (error) {
      if (isNotFound(error)) {
        throw error;
      }

      return { megabytes: 0, unseen: errorText(error), hidden: null };
    }
  }

  private async measureListed(folders: readonly string[], isStrict: boolean): Promise<DiskPart> {
    const result = await this.exec.run(["du", "-scxm", ...folders], { deadlineMs: MEASURE_DEADLINE_MS });
    const total = Number.parseInt(result.stdout.toString("utf8").trim().split("\n").at(-1) ?? "", 10);
    const isDenied = isStrict && UNREADABLE.test(result.stderr);
    const hidden = isDenied ? `du could not read everything (exit code ${result.exitCode}): ${result.stderr.trim().split("\n")[0]}` : null;

    if (Number.isNaN(total)) {
      return { megabytes: 0, unseen: `du printed no total (exit code ${result.exitCode}): ${result.stderr.trim() || "no error output"}`, hidden };
    }

    return { megabytes: total, unseen: null, hidden };
  }

  private async measureDeletedOpen(): Promise<DiskPart> {
    const result = await this.exec.run(["python3", "-I", "-c", DELETED_OPEN_SCRIPT, ...this.folders, ...this.mountedFolders], { deadlineMs: MEASURE_DEADLINE_MS });
    const bytes = deletedOpenBytes(result.stdout.toString("utf8"));

    if (Number.isNaN(bytes)) {
      return { megabytes: 0, unseen: `the scan for deleted files that are still open printed no size (exit code ${result.exitCode}): ${result.stderr.trim().split("\n").at(-1) || "no error output"}`, hidden: null };
    }

    return { megabytes: Math.ceil(bytes / BYTES_PER_MB), unseen: null, hidden: null };
  }
}
