import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chosenTarget } from "./runTarget";

const filled = { title: "Export orders", description: "As CSV", acceptanceCriteria: "One row per order", repos: [] as string[] };

describe("chosenTarget", () => {
  it("is a PBI or a task once one is picked", () => {
    assert.equal(chosenTarget("pbi", null, null, filled, false), null);
    assert.deepEqual(chosenTarget("pbi", 7, null, filled, false), { kind: "pbi", pbiId: 7 });
    assert.deepEqual(chosenTarget("task", null, "GT-1", filled, false), { kind: "task", itemId: "GT-1" });
  });

  it("is a new task once its three fields are filled in, carrying the repos picked", () => {
    assert.deepEqual(chosenTarget("new-task", null, null, filled, false), { kind: "new-task", ...filled });
    assert.deepEqual(chosenTarget("new-task", null, null, { ...filled, repos: ["Sample Repo"] }, false), { kind: "new-task", ...filled, repos: ["Sample Repo"] });
    assert.equal(chosenTarget("new-task", null, null, { ...filled, description: "  " }, false), null);
  });

  it("needs a repo for a flow with a planning or implementation node", () => {
    assert.equal(chosenTarget("new-task", null, null, filled, true), null);
    assert.equal(chosenTarget("new-task", null, null, { ...filled, repos: ["Sample Repo"] }, true)?.kind, "new-task");
  });
});
