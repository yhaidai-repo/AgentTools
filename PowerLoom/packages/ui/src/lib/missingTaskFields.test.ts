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
  it("has nothing to say once title and description are filled in", () => {
    assert.deepEqual(missingTaskFields(formOf({ title: "Export orders", description: "As CSV" })), {});
  });

  it("tells each empty or blank field what is missing", () => {
    assert.deepEqual(missingTaskFields(formOf({ title: "  ", description: "" })), { title: "Give the task a title.", description: "Say what to do." });
  });
});
