import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { writeLine } from "./writeLine.ts";

describe("writing a message", () => {
  it("goes on until a pipe that takes a few bytes at a time has all of them", () => {
    const received: number[] = [];

    writeLine("message", {
      writeSync: (bytes) => {
        received.push(...bytes.subarray(0, 3));

        return Math.min(3, bytes.length);
      },
    });

    assert.equal(Buffer.from(received).toString(), "message\n");
  });

  it("gives up on a pipe that takes nothing", () => {
    let tries = 0;

    assert.throws(() => writeLine("message", { writeSync: () => (tries++, 0) }), /no longer takes/);
    assert.equal(tries, 1000);
  });
});
