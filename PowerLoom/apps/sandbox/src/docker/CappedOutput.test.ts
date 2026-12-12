import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CappedOutput, DEFAULT_MAX_BYTES } from "./CappedOutput";

function filled(length: number, letter: string): Buffer {
  return Buffer.alloc(length, letter);
}

describe("CappedOutput", () => {
  it("keeps all of an output within its cap, whatever the chunks", () => {
    const output = new CappedOutput(100);

    output.add(Buffer.from("first "));
    output.add(Buffer.from("second "));
    output.add(Buffer.from("third"));

    assert.equal(output.toBuffer().toString("utf8"), "first second third");
  });

  it("keeps the first eighth and the last of the rest of an output over its cap, and counts what it dropped", () => {
    const output = new CappedOutput(80);

    output.add(filled(10, "a"));
    output.add(filled(50, "b"));
    output.add(filled(100, "c"));

    const text = output.toBuffer().toString("utf8");

    assert.match(text, /^aaaaaaaaaa\n\[\.\.\. 80 bytes dropped \.\.\.\]\ncccccccccccc/);
    assert.equal(text.endsWith("c".repeat(70)), true);
    assert.equal(text.includes("bbbb"), false);
  });

  it("cuts the one chunk that is larger than the whole cap", () => {
    const output = new CappedOutput(80);

    output.add(Buffer.concat([filled(10, "h"), filled(500, "m"), filled(70, "t")]));

    const text = output.toBuffer().toString("utf8");

    assert.match(text, /^hhhhhhhhhh\n\[\.\.\. 500 bytes dropped \.\.\.\]\ntttttttt/);
    assert.equal(text.endsWith("t".repeat(70)), true);
  });

  it("drops a chunk that was kept once the output grows past the cap, and only as much as it must", () => {
    const output = new CappedOutput(80);

    output.add(filled(10, "h"));
    output.add(filled(30, "x"));
    output.add(filled(40, "y"));
    output.add(filled(5, "z"));

    const text = output.toBuffer().toString("utf8");

    assert.match(text, /\[\.\.\. 5 bytes dropped \.\.\.\]\nxxxxxxxxxxxxxxxxxxxxxxxxx/);
    assert.equal(text.endsWith("y".repeat(40) + "z".repeat(5)), true);
  });

  it("holds a flood of tiny chunks to the cap", () => {
    const output = new CappedOutput(1000);

    for (let index = 0; index < 20_000; index++) {
      output.add(Buffer.from("line\n"));
    }

    const size = output.toBuffer().length;

    assert.ok(size < 1100, `${size} bytes kept`);
    assert.match(output.toBuffer().toString("utf8"), /bytes dropped/);
  });

  it("caps at 8 MB with the first megabyte kept when no cap is given", () => {
    const output = new CappedOutput();

    output.add(filled(1024 * 1024, "a"));
    output.add(filled(9 * 1024 * 1024, "b"));

    const kept = output.toBuffer();

    assert.equal(DEFAULT_MAX_BYTES, 8 * 1024 * 1024);
    assert.ok(kept.length < DEFAULT_MAX_BYTES + 100);
    assert.equal(kept.subarray(0, 1024 * 1024).every((byte) => byte === 0x61), true);
    assert.equal(kept.subarray(kept.length - 7 * 1024 * 1024).every((byte) => byte === 0x62), true);
  });
});
