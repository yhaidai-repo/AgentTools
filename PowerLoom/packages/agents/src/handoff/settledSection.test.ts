import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { settledProblems } from "./settledSection";

const RUN_8859 = [
  "## Done",
  "- Read the PBI.",
  "## Settled (use these, don't re-ask)",
  "- Scope B (Q-30669-001)",
  "- Only a user resolve suppresses re-creation (refinement assumption)",
  "- Hospice ends at month end",
  "## Open",
  "- Which texts show?",
].join("\n");

describe("settledProblems", () => {
  it("refuses a settled point that cites no source or is an assumption, and lets a sourced one pass", () => {
    const problems = settledProblems(RUN_8859);

    assert.equal(problems.length, 2);
    assert.match(problems[0], /Only a user resolve suppresses re-creation/);
    assert.match(problems[0], /move it under Assumptions/);
    assert.match(problems[1], /Hospice ends at month end/);
  });

  it("accepts points that cite a PBI source", () => {
    assert.deepEqual(settledProblems("### Decided\n* Limit is 30 days (AC 2)\n- Shown in the list (PBI description)\n- File is ATT-12"), []);
  });

  it("ignores bullets outside the section and a body without one", () => {
    assert.deepEqual(settledProblems("## Open\n- Guess without a source\n## Assumptions\n- Another guess"), []);
    assert.deepEqual(settledProblems("Plain text"), []);
  });
});
