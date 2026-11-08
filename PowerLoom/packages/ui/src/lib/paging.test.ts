import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pagingOf } from "./paging";

const SIZES = [25, 50, 100];

describe("pagingOf", () => {
  it("starts on the first page of the first size", () => {
    assert.deepEqual(pagingOf(60, {}, SIZES), { page: 1, size: 25, pages: 3 });
  });

  it("takes the page and size the address asks for", () => {
    assert.deepEqual(pagingOf(60, { page: "2", size: "50" }, SIZES), { page: 2, size: 50, pages: 2 });
  });

  it("holds a page beyond the last to the last, and one below the first to the first", () => {
    assert.equal(pagingOf(60, { page: "9" }, SIZES).page, 3);
    assert.equal(pagingOf(60, { page: "0" }, SIZES).page, 1);
    assert.equal(pagingOf(60, { page: "x" }, SIZES).page, 1);
  });

  it("ignores a size that is not offered and counts one page for an empty list", () => {
    assert.equal(pagingOf(60, { size: "7" }, SIZES).size, 25);
    assert.deepEqual(pagingOf(0, {}, SIZES), { page: 1, size: 25, pages: 1 });
  });
});
