import type { Outcome } from "../models/Outcome";
import type { ContainerExec } from "./ContainerExec";

// Docker Desktop's volumes have no size quota, so the workspace (and the run's worktree and its git dir) is measured instead: at most once a minute between commands
// (du on a big tree takes seconds), and once over the cap every new command is refused. While a command runs, DiskGuard measures every few seconds (`recheck`) and stops it
// when the cap is passed. The cap is still soft: a command can write between two measurements. What cannot be bounded this way is bounded outright: see sandboxContainerOptions.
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

  async check(): Promise<Outcome<null>> {
    await this.measureWhenDue();

    return this.verdict();
  }

  /** Measures now, whenever the last measurement was. */
  async recheck(): Promise<Outcome<null>> {
    await this.measure();

    return this.verdict();
  }

  /** Why a command is refused, or was stopped, over the cap. */
  get overCapReason(): string {
    return `The workspace uses ${this.usedMb} MB, over its ${this.capMb} MB cap: delete build output (bin, obj, node_modules) with rm before the next command`;
  }

  private verdict(): Outcome<null> {
    return this.usedMb <= this.capMb ? { ok: true, value: null } : { ok: false, reason: this.overCapReason };
  }

  private async measureWhenDue(): Promise<void> {
    if (Date.now() - this.measuredAt >= MEASURE_EVERY_MS) {
      await this.measure();
    }
  }

  private async measure(): Promise<void> {
    const result = await this.exec.run(["du", "-scxm", ...this.folders], { deadlineMs: MEASURE_DEADLINE_MS });
    const total = result.stdout.toString("utf8").trim().split("\n").at(-1) ?? "";

    this.usedMb = Number.parseInt(total, 10) || this.usedMb;
    this.measuredAt = Date.now();
  }
}
