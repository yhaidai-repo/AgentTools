// The first bytes of a stream; the rest is read and thrown away, so the writer never blocks.
export class CappedText {
  private readonly chunks: Buffer[] = [];
  private room: number;
  private cut = false;

  constructor(maxBytes: number) {
    this.room = maxBytes;
  }

  get truncated(): boolean {
    return this.cut;
  }

  add(chunk: Buffer): void {
    if (this.room === 0) {
      this.cut = true;

      return;
    }

    const kept = chunk.subarray(0, this.room);

    this.chunks.push(kept);
    this.room -= kept.length;
    this.cut = kept.length < chunk.length;
  }

  text(): string {
    return Buffer.concat(this.chunks).toString("utf8");
  }
}
