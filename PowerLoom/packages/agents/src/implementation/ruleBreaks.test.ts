import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PlanningFolder } from "../planning/models/PlanningFolder";
import { ruleBreakProblem } from "./ruleBreaks";

const INSPECT = { phases: [{ dir: "01-archive", phase_id: "01" }] };
const REVIEW = [
  "---", "status: issues_found", "---", "", "# Phase 01: Code Review Report", "", "## Summary", "", "GR-007 holds.", "",
  "## Warnings", "", "### WR-01: Two queries per row", "", "Breaks GR-012.", "", "```csharp", "### not a heading", "// RV-004", "```", "",
  "### WR-02: A slow loop", "", "No rule is broken.", "",
].join("\n");
const GAPS = ["---", "status: gaps_found", "gaps:", "  - truth: \"Layout\"", "    reason: \"GR-003 is broken\"", "deferred:", "  - truth: \"GR-999\"", "---", "", "GR-001 passed."].join("\n");

function folder(files: Record<string, string>): PlanningFolder {
  return { inspect: async () => INSPECT, read: async (path) => files[path] ?? null };
}

const nobody = async () => [];

describe("ruleBreakProblem", () => {
  it("names each rule a review finding or a verification gap still reports, and no other mention", async () => {
    const planning = folder({ "phases/01-archive/01-REVIEW.md": REVIEW, "phases/01-archive/01-VERIFICATION.md": GAPS });
    const problem = await ruleBreakProblem(planning, INSPECT, nobody);

    assert.match(problem!, /GR-012 \(01-REVIEW\.md WR-01\), RV-004 \(01-REVIEW\.md WR-01\), GR-003 \(01-VERIFICATION\.md gap\)\./);
    assert.match(problem!, /Fix each or ask the person/);
    assert.doesNotMatch(problem!, /GR-007|GR-999|GR-001/);
  });

  it("lets a rule pass once a blocking question names it, and keeps refusing the others", async () => {
    const planning = folder({ "phases/01-archive/01-REVIEW.md": REVIEW });

    assert.match((await ruleBreakProblem(planning, INSPECT, async () => ["May GR-012 be broken?"]))!, /: RV-004 /);
    assert.equal(await ruleBreakProblem(planning, INSPECT, async () => ["May GR-012 and RV-004 be broken?"]), null);
  });

  it("passes clean reports and phases without any, without asking for the questions", async () => {
    const asked = async (): Promise<string[]> => { throw new Error("not needed"); };

    assert.equal(await ruleBreakProblem(folder({}), INSPECT, asked), null);
    assert.equal(await ruleBreakProblem(folder({ "phases/01-archive/01-REVIEW.md": "---\nstatus: clean\n---\n\nGR-003 holds.\n" }), INSPECT, asked), null);
  });
});
