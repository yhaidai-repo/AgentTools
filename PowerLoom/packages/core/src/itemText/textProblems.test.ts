import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ITEM_TEXT_LIMITS } from "./itemTextLimits";
import { findingTextProblems, questionTextProblems } from "./textProblems";

const LONG = (limit: number) => "x".repeat(limit + 1);

describe("questionTextProblems", () => {
  it("accepts a short question with its why and options", () => {
    assert.deepEqual(questionTextProblems({ question: "Archive after 7 or 30 days?", why: "The job needs a cut-off.", options: ["7 days", "30 days"], recommended: "30 days" }), []);
  });

  it("names each field that is too long, with its length and its limit", () => {
    const problems = questionTextProblems({ question: LONG(ITEM_TEXT_LIMITS.question), why: LONG(ITEM_TEXT_LIMITS.why), options: ["fine", LONG(ITEM_TEXT_LIMITS.option)] });

    assert.equal(problems.length, 3);
    assert.match(problems[0], /^question is 301 characters; it may be at most 300\./);
    assert.match(problems[1], /^why is 301 characters; it may be at most 300\./);
    assert.match(problems[2], /^option 2 is 101 characters; it may be at most 100\./);
  });

  it("allows text exactly at the limit, not counting the spaces around it", () => {
    assert.deepEqual(questionTextProblems({ question: ` ${"x".repeat(ITEM_TEXT_LIMITS.question)} `, why: "w", options: [] }), []);
  });

  it("refuses a recommended option that is not one of the options", () => {
    const problems = questionTextProblems({ question: "Which?", why: "Because.", options: ["A", "B"], recommended: "C" });

    assert.deepEqual(problems, ['recommended "C" is not one of the options; copy one option exactly.']);
  });
});

describe("findingTextProblems", () => {
  const finding = { text: "The job skips orders.", impact: "Orders stay open.", action: "Fix the filter.", options: [], evidence: ["PBI-1", "docs/a.md"] };

  it("accepts a short finding", () => {
    assert.deepEqual(findingTextProblems(finding), []);
  });

  it("names what was found, the impact, the action and each evidence entry that is too long", () => {
    const problems = findingTextProblems({ ...finding, text: LONG(ITEM_TEXT_LIMITS.finding), impact: LONG(ITEM_TEXT_LIMITS.impact), action: LONG(ITEM_TEXT_LIMITS.action), evidence: ["ok", LONG(ITEM_TEXT_LIMITS.evidenceEntry)] });

    assert.match(problems[0], /^text \(what was found\) is 301 characters; it may be at most 300\./);
    assert.match(problems[1], /^impact is 301 characters/);
    assert.match(problems[2], /^suggested_action is 301 characters/);
    assert.match(problems[3], /^evidence 2 is 201 characters; it may be at most 200\./);
  });

  it("caps the number of evidence entries", () => {
    const problems = findingTextProblems({ ...finding, evidence: Array.from({ length: ITEM_TEXT_LIMITS.evidenceEntries + 1 }, (_, index) => `RUN-${index}`) });

    assert.deepEqual(problems, ["evidence has 9 entries; at most 8. Keep the strongest refs or links."]);
  });
});
