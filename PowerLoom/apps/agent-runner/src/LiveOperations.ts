import { NO_OPERATIONS_SAVED, effectiveOperations, readEffectiveOperations, type OperationsValues } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";

// The operational settings as Settings has them now, read when the runner needs a value (a dispatch, /health, a cleanup),
// so a change counts without a restart. When the database can't be read the last value read stands: the Docker health
// check and a dispatch must not fail because of a setting.
export class LiveOperations {
  private last: OperationsValues;

  constructor(private readonly db: PowerLoomDb, private readonly env: Readonly<Record<string, string | undefined>> = process.env) {
    this.last = effectiveOperations(NO_OPERATIONS_SAVED, env);
  }

  async current(): Promise<OperationsValues> {
    try {
      this.last = await readEffectiveOperations(this.db, this.env);
    } catch (error) {
      console.error("reading the operational settings failed, the last values stay:", error);
    }

    return this.last;
  }

  async maxParallelRuns(): Promise<number> {
    return (await this.current()).maxParallelRuns;
  }
}
