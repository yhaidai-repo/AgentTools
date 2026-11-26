import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { linesOf } from "./linesOf.ts";

describe("splitting a stream into lines", () => {
  it("joins lines and characters cut across chunks and drops an unfinished last line", async () => {
    const bytes = new TextEncoder().encode("first\nsec€ond\nunfinished");
    const lines: string[] = [];

    for await (const line of linesOf(chunked(bytes, 4))) {
      lines.push(line);
    }

    assert.deepEqual(lines, ["first", "sec€ond"]);
  });
});

async function* chunked(bytes: Uint8Array, size: number): AsyncGenerator<Uint8Array> {
  for (let start = 0; start < bytes.length; start += size) {
    yield bytes.subarray(start, start + size);
  }
}
