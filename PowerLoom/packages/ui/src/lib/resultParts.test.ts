import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resultParts } from "./resultParts";

describe("resultParts", () => {
  it("takes the first block as the summary and the rest as details", () => {
    const parts = resultParts("Blocked: restore failed.\n\nLog line 1\nLog line 2\n\n| AC | Met |\n|---|---|\n| 1 | no |");

    assert.equal(parts.summary, "Blocked: restore failed.");
    assert.match(parts.details, /^Log line 1\nLog line 2\n\n\| AC/);
  });

  it("has no details for a one-block result", () => {
    assert.deepEqual(resultParts("All done.\nSecond line of the same block."), { summary: "All done.\nSecond line of the same block.", details: "" });
  });

  it("does not end the block at a blank line inside a code fence", () => {
    const parts = resultParts("Error:\n```\nline\n\nmore\n```\n\nRest");

    assert.equal(parts.summary, "Error:\n```\nline\n\nmore\n```");
    assert.equal(parts.details, "Rest");
  });

  it("takes the block after a lone heading along as the summary", () => {
    const parts = resultParts("# Result\n\nOne line of outcome.\n\nLong notes.");

    assert.equal(parts.summary, "# Result\n\nOne line of outcome.");
    assert.equal(parts.details, "Long notes.");
  });

  it("copes with an empty body", () => {
    assert.deepEqual(resultParts("  "), { summary: "", details: "" });
  });
});

describe("resultParts with a Details heading", () => {
  it("folds everything under ## Details, without the heading", () => {
    const parts = resultParts("Blocked: build failed.\n\nSecond paragraph stays.\n\n## Details\n\nLog\n\n| AC | Met |");

    assert.equal(parts.summary, "Blocked: build failed.\n\nSecond paragraph stays.");
    assert.equal(parts.details, "Log\n\n| AC | Met |");
  });

  it("ignores a Details heading inside a code fence and falls back to the first block", () => {
    const parts = resultParts("First.\n\n```\n## Details\n```\n\nRest");

    assert.equal(parts.summary, "First.");
    assert.match(parts.details, /^```/);
  });

  it("leaves the summary empty-safe when the body starts with the heading", () => {
    assert.deepEqual(resultParts("## Details\nOnly details."), { summary: "", details: "Only details." });
  });
});
