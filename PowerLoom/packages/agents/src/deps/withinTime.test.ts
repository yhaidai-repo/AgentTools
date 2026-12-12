import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { withinTime } from "./withinTime";

describe("withinTime", () => {
  it("returns the value of work that finishes in time", async () => {
    assert.equal(await withinTime(Promise.resolve("up"), 1000), "up");
  });

  it("passes on the failure of the work", async () => {
    await assert.rejects(withinTime(Promise.reject(new Error("no")), 1000), /no/);
  });

  it("returns null for work slower than the limit", async () => {
    assert.equal(await withinTime(new Promise<string>(() => undefined), 10), null);
  });
});
