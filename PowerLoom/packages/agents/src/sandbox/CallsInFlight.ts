// How long past its own timeout a call still counts as running: its timeout is the service's, and a call that has outlived both is not.
const GRACE_MS = 30_000;

/** The shell calls of a run that have started and not ended (the agent's commands, the build route's, run_command). The processes of a call that is running cannot be
 *  told from what an earlier call left, so the look before a skill or sub-agent leaves them out while one runs. A call counts only until its timeout and a grace have
 *  passed, so one that never ends cannot switch that look off for good. */
export class CallsInFlight {
  private readonly deadlines = new Map<number, number>();
  private count = 0;

  async track<T>(timeoutMs: number, action: () => Promise<T>): Promise<T> {
    const id = ++this.count;

    this.deadlines.set(id, Date.now() + timeoutMs + GRACE_MS);

    try {
      return await action();
    } finally {
      this.deadlines.delete(id);
    }
  }

  /** True while a call is running that has not outlived its timeout and the grace. */
  isBusy(now: number = Date.now()): boolean {
    return [...this.deadlines.values()].some((deadline) => deadline > now);
  }
}
