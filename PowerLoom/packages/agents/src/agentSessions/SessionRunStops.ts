// The agent session workers working now, by their run: a person's Cancel stops one of them without stopping the run that asked.
export class SessionRunStops {
  private readonly cancels = new Map<number, () => void>();

  /** Does the worker's work with its run cancellable for as long as it takes; once it has ended there is nothing left to cancel. */
  async whileWorking<T>(runId: number, cancel: () => void, work: () => Promise<T>): Promise<T> {
    this.cancels.set(runId, cancel);

    try {
      return await work();
    } finally {
      this.cancels.delete(runId);
    }
  }

  /** Cancels the worker's run; false when no worker of that run is working. */
  stop(runId: number): boolean {
    const cancel = this.cancels.get(runId);

    cancel?.();

    return cancel !== undefined;
  }
}
