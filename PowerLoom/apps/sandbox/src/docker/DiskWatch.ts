import type { Outcome } from "../models/Outcome";
import type { ContainerExec } from "./ContainerExec";

// Docker Desktop's volumes have no size quota, so the workspace (and the run's worktree and its git dir) is measured instead: at most once a minute between commands
// (du on a big tree takes seconds), and once over the cap every new command is refused. DiskGuard measures every few seconds (`recheck`) for as long as the sandbox lives, and
// stops the whole sandbox when the cap is passed or the measuring fails. What cannot be bounded this way is bounded outright: see sandboxContainerOptions.
const MEASURE_EVERY_MS = 60_000;
const MEASURE_DEADLINE_MS = 120_000;

export class DiskWatch {
  private usedMb = 0;
  private measuredAt = 0;

  constructor(
    private readonly exec: ContainerExec,
    private readonly capMb: number,
    private readonly folders: readonly string[],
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
    const result = await this.exec.run(["du", "-scxm", ...this.folders], { deadlineMs: MEASURE_DEADLINE_MS });
    const total = Number.parseInt(result.stdout.toString("utf8").trim().split("\n").at(-1) ?? "", 10);

    if (Number.isNaN(total)) {
      throw new Error(`du printed no total (exit code ${result.exitCode}): ${result.stderr.trim() || "no error output"}`);
    }

    this.usedMb = total;
    this.measuredAt = Date.now();
  }
}
