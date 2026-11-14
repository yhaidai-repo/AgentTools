import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addedRuleRefs, citedRuleIdsOf, citedRuleRefs } from "./reviewRuleRefs";
import type { BetterReviewDetails } from "@/models/BetterReviewDetails";

const details: BetterReviewDetails = {
  version: 1,
  agent: "better-review",
  commit: "abc",
  mode: { kind: "full", reason: "first review" },
  rules: [
    { id: "RV-007", kind: "lesson", rule: "Name handlers after the event", appliesTo: "all", source: "ADO thread 4412", category: "Naming", scope: "repo" },
    { id: "GR-002", kind: "decision", rule: "No paging on admin lists", appliesTo: "all", source: "RC-1-001", category: "Performance", scope: "global" },
    { id: "RV-003", kind: "decision", rule: "An older rule", appliesTo: "all", source: "RC-1-002" },
    { id: null, kind: "lesson", rule: "Not saved", appliesTo: "all", source: "x", category: "Naming", scope: "repo" },
  ],
  rulesPath: "code-rules/PVS.md",
  globalRulesPath: "code-rules/global.md",
  rulesSaved: true,
  researchTaskIds: [],
  reviewerNotes: [
    { threadId: 4412, verdict: "disagree", coveredBy: null, note: "Contradicts RV-007 and RV-012.", suggestedReply: "Per GR-002 we don't page admin lists; see RV-012 to RV-013." },
    { threadId: 4500, verdict: "covered", coveredBy: "RC-1-004", note: "Same point." },
  ],
};

describe("rules a review added", () => {
  it("shows each saved rule with its category and scope and the note its scope names", () => {
    assert.deepEqual(addedRuleRefs(details), [
      { id: "RV-007", category: "Naming", scope: "repo", path: "code-rules/PVS.md" },
      { id: "GR-002", category: "Performance", scope: "global", path: "code-rules/global.md" },
      { id: "RV-003", category: "General", scope: "repo", path: "code-rules/PVS.md" },
    ]);
  });

  it("has no global note to link on a review from before global rules", () => {
    const older = { ...details, globalRulesPath: undefined, rules: [details.rules[1]] };

    assert.equal(addedRuleRefs(older)[0].path, null);
  });
});

describe("rules a review cited", () => {
  it("finds the ids in the verdict notes and the suggested replies, ranges included, without the ones it added", () => {
    assert.deepEqual(citedRuleIdsOf(details), ["RV-012", "RV-013"]);
  });

  it("takes category and scope from the note, and keeps the bare id for a rule the note no longer lists", () => {
    const read = [{ id: "RV-012", scope: "repo" as const, category: "Data access", kind: "lesson" as const, title: "t", appliesTo: "all", example: null, repo: "PVS", path: "code-rules/PVS.md", text: "" }];

    assert.deepEqual(citedRuleRefs(details, ["RV-012", "GR-009"], read), [
      { id: "RV-012", category: "Data access", scope: "repo", path: "code-rules/PVS.md" },
      { id: "GR-009", category: null, scope: "global", path: "code-rules/global.md" },
    ]);
  });
});
