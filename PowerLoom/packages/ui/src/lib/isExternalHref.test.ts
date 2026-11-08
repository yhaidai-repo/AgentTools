import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isExternalHref } from "./isExternalHref";

describe("isExternalHref", () => {
  it("is true for an absolute http or https address", () => {
    assert.equal(isExternalHref("http://127.0.0.1:3100/pbis/1"), true);
    assert.equal(isExternalHref("https://dev.azure.com/org/project"), true);
  });

  it("is false for the app's own paths and anchors", () => {
    assert.equal(isExternalHref("/pbis/1"), false);
    assert.equal(isExternalHref("#answer"), false);
    assert.equal(isExternalHref("obsidian://open?vault=docs"), false);
  });
});
