import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cutAtWord, plainLine, summaryLine } from "./oneLineSummary";

describe("plainLine", () => {
  it("drops the marks of headings, lists, emphasis, code and links, and joins the lines", () => {
    const markdown = "## PLAN COMPLETE: 01-02\n\n- **Done** the `build`\n- see [the note](https://x.test/n)";

    assert.equal(plainLine(markdown), "PLAN COMPLETE: 01-02 Done the build see the note");
  });
});

describe("cutAtWord", () => {
  it("keeps a text that fits", () => {
    assert.equal(cutAtWord("short text", 20), "short text");
  });

  it("cuts at the last whole word, never inside one", () => {
    assert.equal(cutAtWord("[gsd:dispatch phase=01 plan=02 now]", 26), "[gsd:dispatch phase=01…");
  });

  it("cuts a single long word at the limit", () => {
    assert.equal(cutAtWord("abcdefghijkl", 5), "abcde…");
  });
});

describe("summaryLine", () => {
  it("is plain words cut at a word with an ellipsis", () => {
    assert.equal(summaryLine("## Heading with **many** words in it", 20), "Heading with many…");
  });
});
