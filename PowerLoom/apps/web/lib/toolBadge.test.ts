import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { toolBadgeOf } from "./toolBadge";

describe("toolBadgeOf", () => {
  it("says deletes for a destructive tool, even when it also says it isn't read-only", () => {
    assert.equal(toolBadgeOf({ destructive: true }), "deletes");
    assert.equal(toolBadgeOf({ readOnly: false, destructive: true }), "deletes");
  });

  it("says writes for a tool that isn't read-only", () => {
    assert.equal(toolBadgeOf({ readOnly: false }), "writes");
  });

  it("shows nothing for a read-only tool or unknown annotations", () => {
    assert.equal(toolBadgeOf({ readOnly: true }), null);
    assert.equal(toolBadgeOf({}), null);
    assert.equal(toolBadgeOf(null), null);
  });
});
