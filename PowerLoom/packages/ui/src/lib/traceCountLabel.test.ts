import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { traceCountLabel } from "./traceCountLabel";

describe("traceCountLabel", () => {
  it("counts the events of a trace shown whole", () => {
    assert.equal(traceCountLabel(1500, 1500), "1500 events");
    assert.equal(traceCountLabel(0, 0), "0 events");
  });

  it("says how many of the events a cut trace shows", () => {
    assert.equal(traceCountLabel(1500, 4210), "last 1,500 of 4,210 events");
  });
});
