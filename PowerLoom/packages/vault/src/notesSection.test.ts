import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { extractNotesSection } from "./notesSection";

describe("the user's Notes section", () => {
  it("drops the empty headings an earlier render stacked above the user's text", () => {
    const broken = "# PBI\n\n## Notes\n\n## Notes\n\n## Notes\n\nMy own remark.\n";

    assert.equal(extractNotesSection(broken), "## Notes\n\nMy own remark.\n");
  });

  it("keeps a heading line with a Windows line ending as the section's start", () => {
    assert.equal(extractNotesSection("# PBI\r\n\r\n## Notes\r\nMine\r\n"), "## Notes\r\nMine\n");
  });
});
