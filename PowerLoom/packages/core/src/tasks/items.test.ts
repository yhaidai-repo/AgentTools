import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { takesFiles } from "./items";

describe("takesFiles", () => {
  it("takes files while the task is still to do, blocked included", () => {
    for (const status of ["open", "in-progress", "blocked"]) {
      assert.equal(takesFiles({ status }), true, status);
    }
  });

  it("refuses files once the task is closed or deleted", () => {
    for (const status of ["done", "cancelled", "deleted", "answered"]) {
      assert.equal(takesFiles({ status }), false, status);
    }
  });
});
