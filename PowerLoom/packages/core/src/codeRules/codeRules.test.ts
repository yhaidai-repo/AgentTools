import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { codeRulesPath, GLOBAL_CODE_RULES_PATH, parseCodeRules } from "./codeRuleRegister";
import { codeRuleConflicts, conflictsWith, ruleStatement } from "./codeRuleConflicts";
import { matchingCodeRules } from "./codeRuleFilter";
import { findSameCodeRule, sameRuleGroups } from "./sameCodeRule";
import { citedRuleIds, skillRuleCoverage, skillStatements } from "./skillRuleCoverage";
import { readCodeRuleFiles } from "./readCodeRules";
import { renderCodeRules } from "./renderCodeRules";

function record(id: string, title: string, appliesTo: string, status = "Active"): string {
  return [`### ${id} ${title}`, `> **${status}** · lesson · Created: 2026-10-29`, `- Applies to: ${appliesTo}`, "- Why: style", "- Source: PR 1, ADO thread 1 by Dana"].join("\n");
}

const NOTE = [
  "# Code rules – Repo",
  "## Services",
  record("RV-001", "Return service errors without HTTP status codes", "Services"),
  record("RV-002", "Flag value tuples in added code; ask for a small record", "C# code added by a PR"),
  record("RV-003", "Flag value tuples in added code; ask for a small record", "C# code added by a PR", "Retired"),
  "## Style",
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

describe("code rules register", () => {
  it("reads each rule's category, scope and whether it is active", () => {
    const rules = parseCodeRules(NOTE);

    assert.deepEqual(rules.map((rule) => [rule.id, rule.active, rule.category, rule.scope, rule.kind]), [
      ["RV-001", true, "Services", "repo", "lesson"],
      ["RV-002", true, "Services", "repo", "lesson"],
      ["RV-003", false, "Services", "repo", "lesson"],
      ["RV-004", true, "Style", "repo", "lesson"],
      ["RV-005", true, "Style", "repo", "lesson"],
      ["RV-006", true, "Style", "repo", "lesson"],
    ]);
    assert.equal(rules[0].appliesTo, "Services");
    assert.equal(rules[5].text, record("RV-006", "Name queues after their consumer", "Messaging"));
  });

  it("retires a rule marked [RESOLVED] in its heading and reads global ids", () => {
    const rules = parseCodeRules(["## Naming", "### [RESOLVED] GR-001 Name things", "> **Active** · decision · Created: 2026-11-14", "### GR-002 Name more"].join("\n"));

    assert.deepEqual(rules.map((rule) => [rule.id, rule.active, rule.scope, rule.title]), [["GR-001", false, "global", "Name things"], ["GR-002", true, "global", "Name more"]]);
  });

  it("puts a record before any section under General and ignores headings inside fenced code", () => {
    const note = ["### RV-001 Keep it small", "> **Active** · decision · Created: 2026-11-14", "- Applies to: all", "", "**Example**", "", "Do:", "", "````md", "## Not a section", "### RV-009 not a rule", "```", "````", "", "## Data access", "### RV-002 Filter in the query"].join("\n");
    const rules = parseCodeRules(note);

    assert.deepEqual(rules.map((rule) => [rule.id, rule.category]), [["RV-001", "General"], ["RV-002", "Data access"]]);
    assert.equal(rules[0].example?.do, ["## Not a section", "### RV-009 not a rule", "```"].join("\n"));
  });

  it("reads an example with Do and Don't, whose fence is longer than any run of backticks in the code", () => {
    const text = ["### RV-001 Use a record", "> **Active** · lesson · Created: 2026-11-14", "- Applies to: C#", "", "**Example**", "", "Do:", "", "```csharp", "record Pair(int A, int B);", "```", "", "Don't:", "", "````csharp", "var tuple = (1, 2); // ``` inside", "````"].join("\n");
    const [rule] = parseCodeRules(text);

    assert.deepEqual(rule.example, { language: "csharp", do: "record Pair(int A, int B);", dont: "var tuple = (1, 2); // ``` inside" });
    assert.equal(parseCodeRules(`${text}\n\n### RV-002 Next`).length, 2);
  });

  it("keeps a rule's text exactly as written with Windows line endings", () => {
    const note = NOTE.replaceAll("\n", "\r\n");
    const rules = parseCodeRules(note);

    assert.equal(rules.length, 6);
    assert.ok(note.includes(rules[1].text));
    assert.equal(rules[0].appliesTo, "Services");
  });

  it("gives each rule the scope of its note, whatever its id says", () => {
    const text = ["## Naming", "### RV-001 Name things", "> **Active** · lesson · Created: 2026-11-14"].join("\n");

    assert.equal(parseCodeRules(text)[0].scope, "repo");
    assert.equal(parseCodeRules(text, "global")[0].scope, "global");
    assert.equal(parseCodeRules(text.replace("RV-001", "GR-001"), "repo")[0].scope, "repo");
  });

  it("names the repo's note by the repo, and never as the global one", () => {
    assert.equal(codeRulesPath("My Repo"), "code-rules/My-Repo.md");
    assert.equal(codeRulesPath("global"), "code-rules/repo-global.md");
    assert.equal(GLOBAL_CODE_RULES_PATH, "code-rules/global.md");
  });

  it("finds the same rule regardless of case, punctuation and spacing, but not for another scope", () => {
    const rules = parseCodeRules(NOTE).filter((rule) => rule.active);

    assert.equal(findSameCodeRule(rules, { title: "FLAG value tuples in added code ask for a small record", appliesTo: "C# code added by a PR" })?.id, "RV-002");
    assert.equal(findSameCodeRule(rules, { title: "Flag value tuples in added code; ask for a small record", appliesTo: "Tests" }), null);
    assert.deepEqual(sameRuleGroups(rules).map((group) => group.map((rule) => rule.id)), [["RV-002", "RV-004"]]);
  });
});

describe("reading the notes of a vault", () => {
  const notes = new Map([["code-rules/Repo.md", NOTE], ["code-rules/global.md", ["## Naming", "### GR-001 Name things", "> **Active** · decision · Created: 2026-11-14", "- Applies to: all"].join("\n")]]);
  const read = async (path: string) => notes.get(path) ?? null;

  it("gives the repos' notes that exist, then the global one", async () => {
    const files = await readCodeRuleFiles(read, ["Repo", "Missing", "Repo"]);

    assert.deepEqual(files.map((file) => [file.path, file.repo, file.rules.length]), [["code-rules/Repo.md", "Repo", 6], ["code-rules/global.md", null, 1]]);
  });

  it("renders the active rules per note and category", async () => {
    const text = renderCodeRules(await readCodeRuleFiles(read, ["Repo"]));

    assert.ok(text.includes("# Rules of Repo (code-rules/Repo.md)"));
    assert.ok(text.includes("# Global rules, every repo of the vault (code-rules/global.md)"));
    assert.ok(text.includes("## Services") && text.includes("### RV-001") && text.includes("### GR-001"));
    assert.ok(!text.includes("RV-003"));
  });

  it("filters by category and by path", async () => {
    const rules = (await readCodeRuleFiles(read, ["Repo"])).flatMap((file) => file.rules).filter((rule) => rule.active);

    assert.deepEqual(matchingCodeRules(rules, { category: "style" }).map((rule) => rule.id), ["RV-004", "RV-005", "RV-006"]);
    assert.deepEqual(matchingCodeRules(rules, { path: "src/Services/Orders.cs" }).map((rule) => rule.id), ["RV-001", "RV-002", "RV-004", "RV-005", "GR-001"]);
    assert.deepEqual(matchingCodeRules(rules, { path: "web/app/page.tsx", category: "Style" }).map((rule) => rule.id), []);
  });
});

describe("conflict candidates", () => {
  it("pairs a rule with a skill line that asks for what it forbids, and skips lines citing it", () => {
    const rules = parseCodeRules(NOTE).filter((rule) => rule.active);
    const conflicts = codeRuleConflicts([...rules.map(ruleStatement), ...skillStatements("repo-code-rules", SKILL)]);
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
  it("reads single ids, lists and ranges, repo and global", () => {
    assert.deepEqual(citedRuleIds("(RV-005) and RV-014, RV-026; RV-021 to RV-023; GR-002"), ["RV-005", "RV-014", "RV-026", "RV-021", "RV-022", "RV-023", "GR-002"]);
  });

  it("lists the active rules the skill cites and lacks, the retired ones it still cites and unknown ids", () => {
    const coverage = skillRuleCoverage(parseCodeRules(NOTE), "repo-code-rules", `${SKILL}\n- Old rule (RV-042).`);

    assert.deepEqual(coverage.cited, ["RV-001", "RV-002", "RV-004"]);
    assert.deepEqual(coverage.missing.map((rule) => rule.id), ["RV-005", "RV-006"]);
    assert.deepEqual(coverage.citesRetired, ["RV-003"]);
    assert.deepEqual(coverage.unknown, ["RV-042"]);
  });
});
