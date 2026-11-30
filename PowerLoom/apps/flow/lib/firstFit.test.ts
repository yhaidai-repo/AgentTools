import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { firstFitGroupIds, type FitGroup } from "./firstFit";

const room = { width: 800, height: 500 };

function group(id: string, x: number, y: number, width = 400, height = 200): FitGroup {
  return { id, x, y, width, height };
}

describe("firstFitGroupIds", () => {
  it("fits every group when they show at the least zoom or more", () => {
    assert.deepEqual(firstFitGroupIds([group("a", 0, 0), group("b", 0, 300)], room), ["a", "b"]);
  });

  it("starts from the top-left group and stops before the zoom would fall under the least", () => {
    const groups = [group("far", 3000, 900), group("b", 0, 300), group("a", 0, 0), group("right", 450, 0)];

    assert.deepEqual(firstFitGroupIds(groups, room), ["a", "right", "b"]);
  });

  it("always keeps the first group, even one bigger than the room", () => {
    assert.deepEqual(firstFitGroupIds([group("huge", 0, 0, 5000, 3000), group("b", 0, 3100)], room), ["huge"]);
  });

  it("is empty without groups", () => {
    assert.deepEqual(firstFitGroupIds([], room), []);
  });
});
