// The loopback ports the cases' MCPs listen on: one per open case, from the first port up.
export class PortPool {
  private readonly taken = new Set<number>();

  constructor(
    private readonly first: number,
    private readonly size: number,
  ) {}

  take(): number | null {
    const free = Array.from({ length: this.size }, (_, index) => this.first + index).find((port) => !this.taken.has(port));

    if (free === undefined) {
      return null;
    }

    this.taken.add(free);

    return free;
  }

  release(port: number): void {
    this.taken.delete(port);
  }
}
