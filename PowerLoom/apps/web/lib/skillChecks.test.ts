import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SkillCheckInput } from "@/app/agents/skills/models/SkillCheckInput";
import { skillProblems } from "./skillChecks";

const DESCRIPTION = "Use when reviewing a change.";

function skill(frontmatter: string[], body = "# Reviews"): string {
  return ["---", ...frontmatter, "---", body].join("\n");
}

function sound(body?: string): string {
  return skill(["name: reviews", `description: ${DESCRIPTION}`, "metadata:", "  category: review"], body);
}

function check(content: string, facts: Partial<SkillCheckInput> = {}, paths: string[] = []) {
  const files = ["SKILL.md", ...paths].map((path) => ({ path, size: 10 }));

  return skillProblems({ content, folderName: "reviews", files, shadowedLabels: [], charsPerToken: 4, ...facts });
}

function found(content: string, facts: Partial<SkillCheckInput> = {}, paths: string[] = []): string[] {
  return check(content, facts, paths).map((problem) => `${problem.line} ${problem.severity} ${problem.message}`);
}

describe("skillProblems", () => {
  it("finds nothing in a sound skill", () => {
    assert.deepEqual(found(sound()), []);
  });

  it("refuses a missing and an unclosed frontmatter", () => {
    assert.deepEqual(found("# Reviews"), ["1 error no frontmatter: start with ---, name: and description:"]);
    assert.deepEqual(found("---\nname: reviews"), ["1 error frontmatter isn't closed with ---"]);
  });

  it("refuses frontmatter that isn't YAML", () => {
    assert.deepEqual(found(skill(["description: Use when: always"])), ["1 error frontmatter isn't valid YAML"]);
  });

  it("checks the name against the folder", () => {
    const other = skill(["name: other", `description: ${DESCRIPTION}`, "metadata:", "  category: review"]);
    const none = skill([`description: ${DESCRIPTION}`, "metadata:", "  category: review"]);

    assert.deepEqual(found(other), ['2 error name doesn\'t match the folder "reviews"']);
    assert.deepEqual(found(none), ["1 warning name: is missing"]);
  });

  it("requires a description that says when to use the skill", () => {
    const described = (description: string) => found(skill(["name: reviews", `description: ${description}`, "metadata:", "  category: review"]));

    assert.deepEqual(described(""), ["3 error description: is missing"]);
    assert.deepEqual(described("Reviews changes."), ["3 warning description doesn't say when to use it"]);
    assert.deepEqual(described("Triggers on a review."), []);
  });

  it("warns about a long description and refuses one over the limit", () => {
    const severities = (length: number) => check(skill(["name: reviews", `description: Use ${"x".repeat(length - 4)}`, "metadata:", "  category: review"])).map((problem) => problem.severity);

    assert.deepEqual(severities(400), []);
    assert.deepEqual(severities(401), ["warning"]);
    assert.deepEqual(severities(1024), ["warning"]);
    assert.deepEqual(severities(1025), ["error"]);
  });

  it("warns about a body too long in lines or tokens", () => {
    assert.deepEqual(check(sound("line\n".repeat(500))), []);
    assert.match(found(sound("line\n".repeat(501)))[0], /^7 warning long body \(501 lines/);
    assert.match(found(sound("x".repeat(20_004)))[0], /^7 warning long body \(1 lines, ~5001 tokens\)/);
  });

  it("checks that links point at files of the folder", () => {
    const body = "[a](references/a.md)\n[gone](references/gone.md)\n[out](../other/SKILL.md)\n[run](scripts/run.py)";

    assert.deepEqual(found(sound(body), {}, ["references/a.md", "scripts/run.py"]), [
      "8 error linked file is missing: references/gone.md",
      "9 error link leaves the skill's folder: ../other/SKILL.md",
      "10 warning agents preload only .md links: scripts/run.py",
    ]);
  });

  it("takes a link to a folder of files as there, but not preloaded", () => {
    assert.deepEqual(found(sound("[refs](references/)"), {}, ["references/a.md"]), [
      "1 warning no link reaches references/a.md",
      "7 warning agents preload only .md links: references/",
    ]);
  });

  it("warns about files no link reaches", () => {
    assert.deepEqual(found(sound(), {}, ["notes.md"]), ["1 warning no link reaches notes.md"]);
  });

  it("warns when a later folder's skill of the same name is hidden", () => {
    assert.deepEqual(found(sound(), { shadowedLabels: ["Your skills"] }), ["2 warning hides Your skills's copy"]);
  });

  it("notes a missing category", () => {
    assert.deepEqual(found(skill(["name: reviews", `description: ${DESCRIPTION}`])), ["1 info no category: listed under Other"]);
  });

  it("puts a line's most severe problem first", () => {
    const problems = check(skill(["name: other"]));

    assert.deepEqual(problems.map((problem) => [problem.line, problem.severity]), [[1, "error"], [1, "info"], [2, "error"]]);
  });
});
