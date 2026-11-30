import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { looksLikeLink, searchDelayFor } from "./pbiSearchTiming";

describe("looksLikeLink", () => {
  it("is true for a link and for the start of one, false for words and ids", () => {
    assert.equal(looksLikeLink("https://dev.azure.com/org/project"), true);
    assert.equal(looksLikeLink("htt"), false);
    assert.equal(looksLikeLink("http"), true);
    assert.equal(looksLikeLink("dev.azure.com/org"), true);
    assert.equal(looksLikeLink("free trial"), false);
    assert.equal(looksLikeLink("#26272"), false);
  });
});

describe("searchDelayFor", () => {
  it("searches words and ids after a short pause", () => {
    assert.equal(searchDelayFor("free trial"), 200);
    assert.equal(searchDelayFor("#26272"), 200);
  });

  it("does not search while a link is still partial", () => {
    assert.equal(searchDelayFor("https://dev.azure.com/org/project/_workitems/edit/"), null);
  });

  it("waits longer for a link that names an id, which may still be growing", () => {
    assert.equal(searchDelayFor("https://dev.azure.com/org/project/_workitems/edit/2627"), 600);
  });
});
