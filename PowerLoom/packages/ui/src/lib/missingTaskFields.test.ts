import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { missingTaskFields } from "./missingTaskFields";

function formOf(values: Record<string, string>): FormData {
  const form = new FormData();

  for (const [name, value] of Object.entries(values)) {
    form.append(name, value);
  }

  return form;
}

describe("missingTaskFields", () => {
  it("has nothing to say once title, description and acceptance criteria are filled in", () => {
    assert.deepEqual(missingTaskFields(formOf({ title: "Export orders", description: "As CSV", acceptanceCriteria: "One row per order" })), {});
  });

  it("tells each empty or blank field what is missing", () => {
    assert.deepEqual(missingTaskFields(formOf({ title: "  ", description: "As CSV" })), { title: "Give the task a title.", acceptanceCriteria: "Say when it is done." });
  });
});
