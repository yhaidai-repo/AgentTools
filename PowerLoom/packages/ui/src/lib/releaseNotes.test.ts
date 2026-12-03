import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { offeredUpdateTitle, releaseNotesView } from "./releaseNotes";

describe("releaseNotesView", () => {
  it("is empty without release notes", () => {
    assert.equal(releaseNotesView([]), null);
  });

  it("titles the newest section by its date and leaves the older ones as earlier", () => {
    const newest = { heading: "2026-12-01 - Faster backlog", items: ["The backlog opens faster."] };
    const older = { heading: "2026-11-20", items: ["Update notes show what is new."] };

    assert.deepEqual(releaseNotesView([newest, older]), { title: "2026-12-01", items: newest.items, earlier: [older] });
  });

  it("finds the date in a heading that begins with a version", () => {
    const newest = { heading: "2026.12.3 - 2026-12-03 - Versions", items: ["One."] };

    assert.equal(releaseNotesView([newest])?.title, "2026-12-03");
  });

  it("uses a heading without a date as it is", () => {
    assert.equal(releaseNotesView([{ heading: "Autumn release", items: ["One."] }])?.title, "Autumn release");
  });
});

describe("offeredUpdateTitle", () => {
  const notes = [{ heading: "2026-12-02 - Update popup", items: ["One."] }];

  it("is the newest notes' date and the 7-character commit", () => {
    assert.equal(offeredUpdateTitle(notes, "d1d99e8f0a1b2c3d4e5f"), "2026-12-02 · d1d99e8");
  });

  it("is only the short commit without release notes", () => {
    assert.equal(offeredUpdateTitle([], "d1d99e8f0a1b2c3d4e5f"), "d1d99e8");
  });

  it("is only the date when the commit is unknown", () => {
    assert.equal(offeredUpdateTitle(notes, null), "2026-12-02");
  });

  it("is null when neither is known", () => {
    assert.equal(offeredUpdateTitle([], null), null);
  });

  it("is the version when the release has one, instead of the date and commit", () => {
    assert.equal(offeredUpdateTitle(notes, "d1d99e8f0a1b2c3d4e5f", "2026.12.3"), "2026.12.3");
  });

  it("falls back to the date and commit when the version is null", () => {
    assert.equal(offeredUpdateTitle(notes, "d1d99e8f0a1b2c3d4e5f", null), "2026-12-02 · d1d99e8");
  });
});
