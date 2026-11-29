import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { newPbiFromForm } from "./newPbiForm";

function formOf(fields: Record<string, string>): FormData {
  const form = new FormData();

  for (const [name, value] of Object.entries({ title: "Save fails", ...fields })) {
    form.set(name, value);
  }

  return form;
}

function inputOf(fields: Record<string, string>) {
  const parsed = newPbiFromForm(formOf(fields));

  assert.ok(parsed.ok);

  return parsed.value;
}

describe("newPbiFromForm", () => {
  it("saves a bug's repro, expected and actual text as headed sections of its description", () => {
    const bug = inputOf({ type: "Bug", reproStepsMd: "1. Press save", expectedResultMd: "It saves", actualResultMd: "An error shows" });

    assert.equal(bug.descriptionMd, "### Repro steps\n\n1. Press save\n\n### Expected result\n\nIt saves\n\n### Actual result\n\nAn error shows");
    assert.equal(bug.acceptanceCriteriaMd, null);
  });

  it("leaves out a bug's empty sections, and gives no description when all are empty", () => {
    assert.equal(inputOf({ type: "Bug", reproStepsMd: "  ", actualResultMd: "An error shows" }).descriptionMd, "### Actual result\n\nAn error shows");
    assert.equal(inputOf({ type: "Bug" }).descriptionMd, null);
  });

  it("takes a PBI's description and acceptance criteria as typed, not the bug fields", () => {
    const pbi = inputOf({ type: "Product Backlog Item", descriptionMd: "Saving", acceptanceCriteriaMd: "It saves", reproStepsMd: "1. Press save" });

    assert.equal(pbi.descriptionMd, "Saving");
    assert.equal(pbi.acceptanceCriteriaMd, "It saves");
  });

  it("takes the type, priority and parent, and without them a PBI of priority 2 with no parent", () => {
    const filled = inputOf({ type: "Bug", priority: "1", parent: "PBI-102" });
    const bare = inputOf({});

    assert.deepEqual([filled.type, filled.priority, filled.parentId], ["Bug", 1, 102]);
    assert.deepEqual([bare.type, bare.priority, bare.parentId], ["Product Backlog Item", 2, null]);
  });

  it("refuses a parent that is no PBI id", () => {
    assert.deepEqual(newPbiFromForm(formOf({ parent: "the login one" })), { ok: false, error: "Parent: give the id of a PBI, e.g. 12." });
  });
});
