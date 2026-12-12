import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { groupHeading, groupOf, needsYou } from "./executionGroups";

const badge = (tone: string) => ({ tone, label: tone });

describe("executionGroups", () => {
  it("puts what waits for you and what is blocked together, first", () => {
    assert.equal(needsYou(badge("waits")), true);
    assert.equal(needsYou(badge("blocked")), true);
    assert.equal(groupOf(badge("waits"), true), "needs-you");
    assert.equal(groupOf(badge("blocked"), true), "needs-you");
  });

  it("puts a running execution that needs no one under Running, and every finished one under Finished", () => {
    assert.equal(groupOf(badge("running"), true), "running");
    assert.equal(groupOf(badge("queued"), true), "running");
    assert.equal(groupOf({ tone: "running", label: "starting" }, true), "running");

    for (const tone of ["done", "failed", "cancelled"]) {
      assert.equal(groupOf(badge(tone), false), "finished", tone);
    }
  });

  it("names the groups in plain words", () => {
    assert.deepEqual(["needs-you", "running", "finished"].map((group) => groupHeading(group as "needs-you")), ["Needs you", "Running", "Finished"]);
  });
});
