import type { Outcome } from "../models/Outcome";
import type { ContainerExec } from "./ContainerExec";
import { DELETED_OPEN_SCRIPT, deletedOpenBytes } from "./deletedOpenFiles";

// Docker Desktop's volumes have no size quota, so the workspace (and the run's worktree and its git dir) is measured instead: at most once a minute between commands
// (du on a big tree takes seconds), and once over the cap every new command is refused. DiskGuard measures every few seconds (`recheck`) for as long as the sandbox lives, and
// stops the whole sandbox when the cap is passed or the measuring fails. What cannot be bounded this way is bounded outright: see sandboxContainerOptions.
const MEASURE_EVERY_MS = 60_000;
const MEASURE_DEADLINE_MS = 120_000;
const BYTES_PER_MB = 1024 * 1024;
// du prints this for a folder or file it may not read (a file written through a handle into a folder made chmod 000): the bytes there are unseen, so the measurement has failed.
// Only in the folders the sandbox user owns (the workspace): the run's mounted worktree and git dir may hold a folder of the runner's, or a mode-700 one, that a normal build meets.
const UNREADABLE = /Permission denied/;

export class DiskWatch {
  private usedMb = 0;
  private measuredAt = 0;

  constructor(
    private readonly exec: ContainerExec,
    private readonly capMb: number,
    private readonly folders: readonly string[],
    private readonly mountedFolders: readonly string[] = [],
  ) {}

  /** Measures when the last measurement is old. A measurement that fails (the exec could not run, du printed no total) throws: the caller treats it as over the cap. */
  async check(): Promise<Outcome<null>> {
    await this.measureWhenDue();

    return this.verdict();
  }

  /** Measures now, whenever the last measurement was; throws like `check`. */
  async recheck(): Promise<Outcome<null>> {
    await this.measure();

    return this.verdict();
  }

  /** Why a command is refused, or the sandbox stopped, over the cap. */
  get overCapReason(): string {
    return `the workspace uses ${this.usedMb} MB, over its ${this.capMb} MB cap`;
  }

  private verdict(): Outcome<null> {
    return this.usedMb <= this.capMb ? { ok: true, value: null } : { ok: false, reason: `Not run: ${this.overCapReason}, and a sandbox over its cap is stopped, with everything in it` };
  }

  private async measureWhenDue(): Promise<void> {
    if (Date.now() - this.measuredAt >= MEASURE_EVERY_MS) {
      await this.measure();
    }
  }

  private async measure(): Promise<void> {
    const listed = await this.measureListed(this.folders, true);
    const mounted = this.mountedFolders.length > 0 ? await this.measureListed(this.mountedFolders, false) : 0;
    const hidden = await this.measureDeletedOpen();

    this.usedMb = listed + mounted + hidden;
    this.measuredAt = Date.now();
  }

  private async measureListed(folders: readonly string[], isStrict: boolean): Promise<number> {
    const result = await this.exec.run(["du", "-scxm", ...folders], { deadlineMs: MEASURE_DEADLINE_MS });
    const total = Number.parseInt(result.stdout.toString("utf8").trim().split("\n").at(-1) ?? "", 10);

    if (isStrict && UNREADABLE.test(result.stderr)) {
      throw new Error(`du could not read everything (exit code ${result.exitCode}): ${result.stderr.trim().split("\n")[0]}`);
    }

    if (Number.isNaN(total)) {
      throw new Error(`du printed no total (exit code ${result.exitCode}): ${result.stderr.trim() || "no error output"}`);
    }

    return total;
  }

  private async measureDeletedOpen(): Promise<number> {
    const result = await this.exec.run(["python3", "-I", "-c", DELETED_OPEN_SCRIPT, ...this.folders, ...this.mountedFolders], { deadlineMs: MEASURE_DEADLINE_MS });
    const bytes = deletedOpenBytes(result.stdout.toString("utf8"));

    if (Number.isNaN(bytes)) {
      throw new Error(`the scan for deleted files that are still open printed no size (exit code ${result.exitCode}): ${result.stderr.trim().split("\n").at(-1) || "no error output"}`);
    }

    return Math.ceil(bytes / BYTES_PER_MB);
  }
}
