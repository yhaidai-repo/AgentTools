import assert from "node:assert/strict";
import { it } from "node:test";
import { itemRef } from "./refNames";

it("names only a task by TASK-<id>, any action or a type an agent added", () => {
  for (const kind of ["research", "implement", "vault-review", "security-review"]) {
    assert.equal(itemRef({ id: "GT-7-001", kind }), "TASK-GT-7-001", kind);
  }
});

it("keeps the item id of a question, a finding, a human task and a result", () => {
  for (const kind of ["question", "finding", "human", "research-result", "test-report", "demonstration-result"]) {
    assert.equal(itemRef({ id: "Q-7-001", kind }), "Q-7-001", kind);
  }
});
