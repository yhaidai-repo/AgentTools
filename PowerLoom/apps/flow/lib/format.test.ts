import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatDuration } from "./format";

describe("formatDuration", () => {
  it("writes seconds under a minute, minutes under an hour, then hours and minutes", () => {
    assert.equal(formatDuration(0.4), "0 s");
    assert.equal(formatDuration(45), "45 s");
    assert.equal(formatDuration(60 * 12 + 5), "12 min");
    assert.equal(formatDuration(3600 + 5 * 60), "1 h 5 min");
  });
});
