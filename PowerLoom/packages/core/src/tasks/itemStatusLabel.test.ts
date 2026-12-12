import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { itemStatusLabel } from "./itemStatusLabel";

describe("itemStatusLabel", () => {
  it("reads a dismissed item as rejected", () => {
    assert.equal(itemStatusLabel({ status: "dismissed" }), "rejected");
  });

  it("keeps every other status", () => {
    for (const status of ["open", "answered", "cancelled", "done"]) {
      assert.equal(itemStatusLabel({ status }), status);
    }
  });
});
