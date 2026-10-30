import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseReviewRules } from "./reviewRuleRegister";
import { conflictsWith, reviewRuleConflicts, ruleStatement } from "./reviewRuleConflicts";
import { findSameReviewRule, sameRuleGroups } from "./sameReviewRule";
import { citedRuleIds, skillRuleCoverage, skillStatements } from "./skillRuleCoverage";

function record(id: string, title: string, appliesTo: string, status = "Active"): string {
  return [`## ${id} ${title}`, `> **${status}** · lesson · Created: 2026-10-29`, `- Applies to: ${appliesTo}`, "- Why: style", "- Source: PR 1, ADO thread 1 by Dana"].join("\n");
}

const NOTE = [
  "# Review rules – Repo",
  record("RV-001", "Return service errors without HTTP status codes", "Services"),
  record("RV-002", "Flag value tuples in added code; ask for a small record", "C# code added by a PR"),
  record("RV-003", "Flag value tuples in added code; ask for a small record", "C# code added by a PR", "Retired"),
  record("RV-004", "flag value tuples in added code, ask for a small record.", "C# code added by a PR"),
  record("RV-005", "Don't ask for braces on a lone if whose body is on the next line", "C# code"),
  record("RV-006", "Name queues after their consumer", "Messaging"),
].join("\n\n");

const SKILL = [
  "---",
  "name: repo-code-rules",
  "description: Code rules",
  "---",
  "# Rules",
  "- Braces on every if and else body, even a lone if with its body on the next line.",
  "- No value tuples in added code (RV-002 to RV-004).",
  "- Build service errors with Problems.Conflict (HTTP status codes 400/409).",
  "```csharp",
  "if (x) return; // no braces here",
  "```",
  "- Services carry no HTTP status codes (RV-001).",
].join("\n");

describe("review rules register", () => {
  it("reads each rule's scope and whether it is active", () => {
    const rules = parseReviewRules(NOTE);

    assert.deepEqual(rules.map((rule) => [rule.id, rule.active]), [["RV-001", true], ["RV-002", true], ["RV-003", false], ["RV-004", true], ["RV-005", true], ["RV-006", true]]);
    assert.equal(rules[0].appliesTo, "Services");
  });

  it("finds the same rule regardless of case, punctuation and spacing, but not for another scope", () => {
    const rules = parseReviewRules(NOTE).filter((rule) => rule.active);

    assert.equal(findSameReviewRule(rules, { title: "FLAG value tuples in added code ask for a small record", appliesTo: "C# code added by a PR" })?.id, "RV-002");
    assert.equal(findSameReviewRule(rules, { title: "Flag value tuples in added code; ask for a small record", appliesTo: "Tests" }), null);
    assert.deepEqual(sameRuleGroups(rules).map((group) => group.map((rule) => rule.id)), [["RV-002", "RV-004"]]);
  });
});

describe("conflict candidates", () => {
  it("pairs a rule with a skill line that asks for what it forbids, and skips lines citing it", () => {
    const rules = parseReviewRules(NOTE).filter((rule) => rule.active);
    const conflicts = reviewRuleConflicts([...rules.map(ruleStatement), ...skillStatements("repo-code-rules", SKILL)]);
    const pairs = conflicts.map((conflict) => `${conflict.first} × ${conflict.second}`);

    assert.ok(pairs.includes("RV-001 × repo-code-rules line 8"), pairs.join(", "));
    assert.ok(pairs.includes("RV-005 × repo-code-rules line 6"), pairs.join(", "));
    assert.ok(!pairs.includes("RV-001 × repo-code-rules line 12"), pairs.join(", "));
    assert.ok(!pairs.some((pair) => pair.includes("line 10")), "code blocks aren't statements");
  });

  it("finds nothing for unrelated rules", () => {
    const conflicts = conflictsWith(ruleStatement({ id: "new", title: "Never log a password" }), [ruleStatement({ id: "RV-006", title: "Name queues after their consumer" })]);

    assert.deepEqual(conflicts, []);
  });
});

describe("skill coverage", () => {
  it("reads single ids, lists and ranges", () => {
    assert.deepEqual(citedRuleIds("(RV-005) and RV-014, RV-026; RV-021 to RV-023"), ["RV-005", "RV-014", "RV-026", "RV-021", "RV-022", "RV-023"]);
  });

  it("lists the active rules the skill cites and lacks, the retired ones it still cites and unknown ids", () => {
    const coverage = skillRuleCoverage(parseReviewRules(NOTE), "repo-code-rules", `${SKILL}\n- Old rule (RV-042).`);

    assert.deepEqual(coverage.cited, ["RV-001", "RV-002", "RV-004"]);
    assert.deepEqual(coverage.missing.map((rule) => rule.id), ["RV-005", "RV-006"]);
    assert.deepEqual(coverage.citesRetired, ["RV-003"]);
    assert.deepEqual(coverage.unknown, ["RV-042"]);
  });
});
