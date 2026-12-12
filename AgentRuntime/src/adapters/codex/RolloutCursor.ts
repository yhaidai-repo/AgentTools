import { open } from "node:fs/promises";
import type { FileHandle } from "node:fs/promises";
import type { CodexThreadReport } from "./models/CodexThreadReport";
import { CodexThreadReader } from "./CodexThreadReader";
import { objectOf } from "./codexWindows";

const CHUNK_BYTES = 1024 * 1024;
const NEWLINE = 0x0a;

// Where one rollout was read up to, and what its lines said so far: a call reads only what was appended since the last one.
export class RolloutCursor {
  private offset = 0;
  private partial = Buffer.alloc(0);
  private reader = new CodexThreadReader();
  private queue: Promise<unknown> = Promise.resolve();

  /** Reads what the rollout gained since the last call; calls on one cursor run one after the other. */
  advance(path: string): Promise<CodexThreadReport> {
    const next = this.queue.then(() => this.readAppended(path));

    this.queue = next.catch(() => undefined);

    return next;
  }

  private async readAppended(path: string): Promise<CodexThreadReport> {
    const handle = await open(path, "r");

    try {
      const { size } = await handle.stat();

      if (size < this.offset) {
        this.reset();
      }

      await this.readUpTo(handle, size);
    } finally {
      await handle.close();
    }

    return this.reader.result();
  }

  private reset(): void {
    this.offset = 0;
    this.partial = Buffer.alloc(0);
    this.reader = new CodexThreadReader();
  }

  private async readUpTo(handle: FileHandle, size: number): Promise<void> {
    while (this.offset < size) {
      const buffer = Buffer.alloc(Math.min(CHUNK_BYTES, size - this.offset));
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, this.offset);

      if (bytesRead === 0) {
        return;
      }

      this.offset += bytesRead;
      this.feed(buffer.subarray(0, bytesRead));
    }
  }

  private feed(chunk: Buffer): void {
    const data = Buffer.concat([this.partial, chunk]);
    const lastBreak = data.lastIndexOf(NEWLINE);

    this.partial = data.subarray(lastBreak + 1);
    data.subarray(0, Math.max(0, lastBreak)).toString("utf8").split("\n").forEach((line) => this.addLine(line));
    this.addCompletePartial();
  }

  // A last line without its newline yet counts once it is a whole JSON object, as a line reader would give it.
  private addCompletePartial(): void {
    const entry = entryOf(this.partial.toString("utf8"));

    if (Object.keys(entry).length > 0) {
      this.reader.add(entry);
      this.partial = Buffer.alloc(0);
    }
  }

  private addLine(line: string): void {
    if (line.trim() !== "") {
      this.reader.add(entryOf(line));
    }
  }
}

function entryOf(line: string): Record<string, unknown> {
  try {
    return objectOf(JSON.parse(line));
  } catch {
    return {};
  }
}
