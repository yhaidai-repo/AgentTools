import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addedFindings, withoutRepeats } from "./addedFindings";
import type { CheckFinding } from "./models/CheckFinding";

function finding(path: string, line: number, id = "W1", message = "message", severity: "warning" | "error" = "warning"): CheckFinding {
  return { path, line, id, message, severity };
}

describe("addedFindings", () => {
  it("is empty when the head has what the base has, though its lines moved", () => {
    assert.deepEqual(addedFindings([finding("a.cs", 30)], [finding("a.cs", 10)]), []);
  });

  it("keeps a finding of a rule or message the base lacks, and one in another file", () => {
    const added = addedFindings([finding("a.cs", 1, "W2"), finding("b.cs", 1), finding("a.cs", 2, "W1", "other")], [finding("a.cs", 1)]);

    assert.equal(added.length, 3);
  });

  it("counts: a second copy of a finding the base has once is new", () => {
    const added = addedFindings([finding("a.cs", 5), finding("a.cs", 20)], [finding("a.cs", 5)]);

    assert.deepEqual(added.map((entry) => entry.line), [20]);
  });

  it("lists errors before warnings and otherwise keeps the head's order", () => {
    const added = addedFindings([finding("a.cs", 1), finding("b.cs", 2, "E1", "m", "error"), finding("c.cs", 3)], []);

    assert.deepEqual(added.map((entry) => entry.path), ["b.cs", "a.cs", "c.cs"]);
  });
});

describe("withoutRepeats", () => {
  it("drops a finding printed twice, as MSBuild does in its summary, and keeps the same message on another line", () => {
    const once = withoutRepeats([finding("a.cs", 1), finding("a.cs", 1), finding("a.cs", 2)]);

    assert.deepEqual(once.map((entry) => entry.line), [1, 2]);
  });
});
