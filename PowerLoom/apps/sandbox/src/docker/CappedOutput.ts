// What one stream of a process may keep: the start (the command line, the first errors) and the end (the result) of what it printed.
export const DEFAULT_MAX_BYTES = 8 * 1024 * 1024;
const HEAD_SHARE = 8;

// A process's output with a byte cap, enforced while it arrives: the first 1/8 of the cap stays, then the last of the rest, and the bytes
// in between are dropped and counted in a line where they were.
export class CappedOutput {
  private readonly headLimit: number;
  private readonly tailLimit: number;
  private readonly head: Buffer[] = [];
  private readonly tail: Buffer[] = [];
  private headBytes = 0;
  private tailBytes = 0;
  private dropped = 0;

  constructor(maxBytes: number = DEFAULT_MAX_BYTES) {
    this.headLimit = Math.floor(maxBytes / HEAD_SHARE);
    this.tailLimit = maxBytes - this.headLimit;
  }

  add(chunk: Buffer): void {
    const room = this.headLimit - this.headBytes;
    const forHead = chunk.subarray(0, room);

    if (forHead.length > 0) {
      this.head.push(forHead);
      this.headBytes += forHead.length;
    }

    this.addToTail(chunk.subarray(forHead.length));
  }

  toBuffer(): Buffer {
    const marker = this.dropped > 0 ? [Buffer.from(`\n[... ${this.dropped} bytes dropped ...]\n`, "utf8")] : [];

    return Buffer.concat([...this.head, ...marker, ...this.tail]);
  }

  private addToTail(chunk: Buffer): void {
    if (chunk.length === 0) {
      return;
    }

    this.tail.push(chunk);
    this.tailBytes += chunk.length;
    this.dropFromFront(this.tailBytes - this.tailLimit);
  }

  private dropFromFront(excess: number): void {
    let left = excess;

    while (left > 0) {
      const first = this.tail[0];
      const cut = Math.min(left, first.length);

      if (cut === first.length) {
        this.tail.shift();
      } else {
        this.tail[0] = first.subarray(cut);
      }

      this.tailBytes -= cut;
      this.dropped += cut;
      left -= cut;
    }
  }
}
