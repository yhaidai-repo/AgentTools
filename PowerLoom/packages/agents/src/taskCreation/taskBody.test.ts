import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { bodyWithDoneWhen } from "./taskBody";

describe("a created task's body", () => {
  it("ends with its done-when paragraph", () => {
    assert.equal(bodyWithDoneWhen("Map the export.", "the map is in the note"), "Map the export.\n\nDone when: the map is in the note");
  });

  it("keeps a goal that already holds the line, whatever its line endings", () => {
    const crlf = "Map the export.\r\n\r\nDone when: the map is in the note\r\n";
    const cr = "Map the export.\r\rDone when: the map is in the note";

    assert.equal(bodyWithDoneWhen(crlf, "the map is in the note"), crlf);
    assert.equal(bodyWithDoneWhen(cr, "the map is in the note"), cr);
  });

  it("adds the line once when the goal holds another done-when", () => {
    const body = bodyWithDoneWhen("Map the export.\r\nDone when: something else", "the map is in the note");

    assert.equal(body.split("Done when: the map is in the note").length, 2);
  });
});
