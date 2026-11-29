import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { customTaskTypes } from "./customTaskTypes";

describe("the task types agents added", () => {
  it("leave out every built-in type, the actions only a person creates included", () => {
    const agents = [{ handles: ["implement", "fix"] }, { handles: ["demonstration"] }, { handles: ["research", "security-review"] }];

    assert.deepEqual(customTaskTypes(agents), ["security-review"]);
  });

  it("list each added type once, sorted", () => {
    assert.deepEqual(customTaskTypes([{ handles: ["zeta", "alpha"] }, { handles: ["alpha"] }]), ["alpha", "zeta"]);
  });
});
