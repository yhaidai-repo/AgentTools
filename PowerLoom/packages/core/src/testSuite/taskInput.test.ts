import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { testSuiteBlock, testSuiteInput, testSuiteOfDescription, testSuiteProblem, testSuiteTaskDescription } from "./taskInput";

const input = testSuiteInput.parse({ mode: "regression", repo: "AgentTools-flow", features: ["autotest"], notes: ["adoa/autotest/note.md"] });

describe("testSuiteTaskDescription", () => {
  it("keeps another type's description as it is, and refuses a suite input for it", () => {
    assert.deepEqual(testSuiteTaskDescription("research", "Find the cause.", null), { ok: true, value: "Find the cause." });
    assert.equal(testSuiteTaskDescription("research", "Find it.", input).ok, false);
  });

  it("keeps a test description without a block", () => {
    assert.deepEqual(testSuiteTaskDescription("test", "Test the PBI.", null), { ok: true, value: "Test the PBI." });
  });

  it("writes the input as the task's test-suite block, defaults filled in", () => {
    const described = testSuiteTaskDescription("test", "Replay the feature.", input);
    const value = described.ok ? described.value : "";

    assert.match(value, /^Replay the feature\.\n\n```test-suite\n/);
    assert.deepEqual(testSuiteOfDescription(value), { mode: "regression", repo: "AgentTools-flow", features: ["autotest"], notes: ["adoa/autotest/note.md"], build: "" });
  });

  it("replaces a block the description already has", () => {
    const old = testSuiteBlock({ ...input, features: ["old"] });
    const value = testSuiteTaskDescription("test", `Replay.${old}`, input);

    assert.equal(value.ok ? value.value.match(/```test-suite/g)?.length : 0, 1);
    assert.deepEqual(testSuiteOfDescription(value.ok ? value.value : "")?.features, ["autotest"]);
  });

  it("refuses an invalid block the description carries, and an invalid input", () => {
    const broken = "Replay.\n\n```test-suite\n{\"mode\":\"nightly\"}\n```";

    assert.equal(testSuiteTaskDescription("test", broken, null).ok, false);
    assert.equal(testSuiteOfDescription(broken), null);
    assert.match(testSuiteProblem(broken) ?? "", /mode/);
    assert.equal(testSuiteProblem("no block"), null);
    assert.equal(testSuiteTaskDescription("test", "x", { ...input, notes: ["a.md", "b.md", "c.md", "d.md", "e.md", "f.md"] }).ok, false);
    assert.equal(testSuiteTaskDescription("test", "x", { ...input, notes: ["../secret.md"] }).ok, false);
    assert.equal(testSuiteTaskDescription("test", "x", { ...input, features: ["Not A Slug"] }).ok, false);
  });
});
