import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { problemLines } from "./problemLines";

describe("problemLines", () => {
  it("splits a prettified error into one problem per line without the markers", () => {
    assert.deepEqual(problemLines("✖ Edge \"e1\" goes nowhere\n  → at nodes[1]\n\n✖ Name is required"), ["Edge \"e1\" goes nowhere", "at nodes[1]", "Name is required"]);
  });

  it("keeps a plain message as it is", () => {
    assert.deepEqual(problemLines("Flow FL-001 has a running execution; cancel it first."), ["Flow FL-001 has a running execution; cancel it first."]);
    assert.deepEqual(problemLines("   "), ["   "]);
  });
});
