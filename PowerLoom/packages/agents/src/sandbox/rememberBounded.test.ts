import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { rememberBounded } from "./rememberBounded";

describe("rememberBounded", () => {
  it("drops the oldest entry past the cap", () => {
    const map = new Map<string, number>();

    for (const [index, key] of ["a", "b", "c"].entries()) {
      rememberBounded(map, key, index, 2);
    }

    assert.deepEqual([...map.keys()], ["b", "c"]);
  });

  it("makes a stored-again key the newest", () => {
    const map = new Map<string, number>();

    rememberBounded(map, "a", 1, 2);
    rememberBounded(map, "b", 2, 2);
    rememberBounded(map, "a", 3, 2);
    rememberBounded(map, "c", 4, 2);

    assert.deepEqual([...map.keys()], ["a", "c"]);
  });
});
