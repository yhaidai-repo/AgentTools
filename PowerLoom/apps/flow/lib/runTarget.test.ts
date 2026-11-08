import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chosenTarget, newTaskProblems, newTaskTarget } from "./runTarget";

function filled(values: Record<string, string | string[]> = {}): FormData {
  const form = new FormData();

  for (const [name, value] of Object.entries({ title: "Export orders", description: "As CSV", acceptanceCriteria: "One row per order", repos: [], ...values })) {
    for (const item of Array.isArray(value) ? value : [value]) {
      form.append(name, item);
    }
  }

  return form;
}

describe("chosenTarget", () => {
  it("is a PBI or a task once one is picked", () => {
    assert.equal(chosenTarget("pbi", null, null), null);
    assert.deepEqual(chosenTarget("pbi", 7, null), { kind: "pbi", pbiId: 7 });
    assert.deepEqual(chosenTarget("task", null, "GT-1"), { kind: "task", itemId: "GT-1" });
  });

  it("leaves a new task to its form", () => {
    assert.equal(chosenTarget("new-task", 7, "GT-1"), null);
  });
});

describe("newTaskTarget", () => {
  it("carries the three fields and the repos picked", () => {
    assert.deepEqual(newTaskTarget(filled()), { kind: "new-task", title: "Export orders", description: "As CSV", acceptanceCriteria: "One row per order", repos: [] });
    assert.deepEqual(newTaskTarget(filled({ repos: ["Sample Repo"] })), { kind: "new-task", title: "Export orders", description: "As CSV", acceptanceCriteria: "One row per order", repos: ["Sample Repo"] });
  });
});

describe("newTaskProblems", () => {
  it("has none once the three fields are filled in", () => {
    assert.deepEqual(newTaskProblems(filled(), false), {});
  });

  it("names each empty field", () => {
    assert.deepEqual(Object.keys(newTaskProblems(filled({ description: "  ", title: "" }), false)), ["title", "description"]);
  });

  it("needs a repo for a flow with a planning or implementation node", () => {
    assert.deepEqual(Object.keys(newTaskProblems(filled(), true)), ["repos"]);
    assert.deepEqual(newTaskProblems(filled({ repos: ["Sample Repo"] }), true), {});
  });
});
