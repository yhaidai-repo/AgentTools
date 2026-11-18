import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pageOf, pagesOf, pageSizeOf } from "./taskEntryPage";

describe("the Tasks list's pager", () => {
  it("takes a page size core offers, else the first", () => {
    assert.equal(pageSizeOf("50"), 50);
    assert.equal(pageSizeOf("7"), 25);
    assert.equal(pageSizeOf(undefined), 25);
  });

  it("makes one page of an empty list and a page of every started size", () => {
    assert.equal(pagesOf(0, 25), 1);
    assert.equal(pagesOf(25, 25), 1);
    assert.equal(pagesOf(26, 25), 2);
  });

  it("holds the requested page between the first and the last", () => {
    assert.equal(pageOf(undefined, 4), 1);
    assert.equal(pageOf("0", 4), 1);
    assert.equal(pageOf("9", 4), 4);
    assert.equal(pageOf("3", 4), 3);
  });
});
