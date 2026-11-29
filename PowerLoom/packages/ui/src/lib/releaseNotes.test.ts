import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { releaseNotesView } from "./releaseNotes";

describe("releaseNotesView", () => {
  it("is empty without release notes", () => {
    assert.equal(releaseNotesView([]), null);
  });

  it("titles the newest section by its date and leaves the older ones as earlier", () => {
    const newest = { heading: "2026-12-01 - Faster backlog", items: ["The backlog opens faster."] };
    const older = { heading: "2026-11-20", items: ["Update notes show what is new."] };

    assert.deepEqual(releaseNotesView([newest, older]), { title: "PowerLoom 2026-12-01 is available", items: newest.items, earlier: [older] });
  });

  it("uses a heading without a date as it is", () => {
    assert.equal(releaseNotesView([{ heading: "Autumn release", items: ["One."] }])?.title, "PowerLoom Autumn release is available");
  });
});
