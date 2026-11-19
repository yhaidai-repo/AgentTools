import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { COMMANDS } from "./commandRegistry";
import { getPbiUserNotesCommand } from "./getPbiUserNotesCommand";
import { savePbiUserNotesCommand } from "./savePbiUserNotesCommand";
import { saveTaskNotesCommand } from "./saveTaskNotesCommand";

describe("the user's own notes", () => {
  const names = COMMANDS.map((command) => command.name);

  it("can be saved from the pages only: no tool of an assistant or an agent writes them", () => {
    assert.ok(!names.includes(savePbiUserNotesCommand.name));
    assert.ok(!names.includes(saveTaskNotesCommand.name));
    assert.ok(!names.some((name) => /notes\.save|userNotes\.save/i.test(name)));
  });

  it("can still be read by the tools, since the agents read them", () => {
    assert.ok(names.includes(getPbiUserNotesCommand.name));
  });
});
