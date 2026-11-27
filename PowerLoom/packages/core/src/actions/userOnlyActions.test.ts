import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ACTIONS } from "./actionRegistry";
import { getPbiUserNotesAction } from "./getPbiUserNotesAction";
import { savePbiUserNotesAction } from "./savePbiUserNotesAction";
import { saveTaskNotesAction } from "./saveTaskNotesAction";

describe("the user's own notes", () => {
  const names = ACTIONS.map((action) => action.name);

  it("can be saved from the pages only: no tool of an assistant or an agent writes them", () => {
    assert.ok(!names.includes(savePbiUserNotesAction.name));
    assert.ok(!names.includes(saveTaskNotesAction.name));
    assert.ok(!names.some((name) => /notes\.save|userNotes\.save/i.test(name)));
  });

  it("can still be read by the tools, since the agents read them", () => {
    assert.ok(names.includes(getPbiUserNotesAction.name));
  });
});
