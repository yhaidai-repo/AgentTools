// The time one load has for building.
export class Deadline {
  private readonly end: number;

  constructor(readonly seconds: number) {
    this.end = Date.now() + seconds * 1000;
  }

  /** Infinite for a deadline of infinitely many seconds. */
  get remainingMilliseconds(): number {
    return Math.max(0, Math.ceil(this.end - Date.now()));
  }
}
