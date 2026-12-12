import { cutOutput } from "./cutOutput";

// A session's output, its last `capacity` characters kept; each read returns what came since the read before.
export class OutputBuffer {
  // The output in chunks, so that dropping the oldest characters never copies the rest of it.
  private chunks: string[] = [];
  private length = 0;
  // Characters dropped from the front so far, and how far the reader has read, both counted from the session's start.
  private dropped = 0;
  private readTo = 0;

  constructor(private readonly capacity: number) {}

  append(chunk: string): void {
    if (chunk.length === 0) {
      return;
    }

    this.chunks.push(chunk);
    this.length += chunk.length;

    this.dropExcess();
  }

  read(maxChars: number): { text: string; truncated: boolean } {
    const lost = Math.max(0, this.dropped - this.readTo);
    const unread = this.text().slice(Math.max(0, this.readTo - this.dropped));

    this.readTo = this.dropped + this.length;

    const cut = cutOutput(unread, maxChars, "");

    return lost > 0 ? { text: `[… ${lost} earlier characters were dropped]\n${cut.text}`, truncated: true } : cut;
  }

  private text(): string {
    return this.chunks.join("");
  }

  private dropExcess(): void {
    let excess = this.length - this.capacity;

    while (excess > 0 && excess >= this.chunks[0].length) {
      excess = this.dropFirstChunk(excess);
    }

    if (excess > 0) {
      this.cutFirstChunk(excess);
    }
  }

  private dropFirstChunk(excess: number): number {
    const chunk = this.chunks.shift() ?? "";

    this.forget(chunk.length);

    return excess - chunk.length;
  }

  private cutFirstChunk(count: number): void {
    this.chunks[0] = this.chunks[0].slice(count);
    this.forget(count);
  }

  private forget(count: number): void {
    this.length -= count;
    this.dropped += count;
  }
}
