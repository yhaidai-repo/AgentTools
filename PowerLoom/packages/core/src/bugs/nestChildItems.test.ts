import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nestChildItems } from "./nestChildItems";

function item(adoId: number, parentId: number | null) {
  return { adoId, parentId, title: `PBI ${adoId}`, type: "Product Backlog Item", source: "powerloom", adoState: null, pipelineStatus: "new", bugSource: null } as never;
}

describe("nestChildItems", () => {
  it("lists each item right before its own children, with the depth", () => {
    const items = [item(6, 2), item(2, 1), item(3, 1), item(4, 3), item(5, 4)];

    assert.deepEqual(nestChildItems(1, items).map((found) => [found.adoId, found.depth]), [[2, 0], [6, 1], [3, 0], [4, 1], [5, 2]]);
  });

  it("leaves out the items of another tree", () => {
    assert.deepEqual(nestChildItems(1, [item(2, 1), item(8, 7)]).map((found) => found.adoId), [2]);
  });

  it("ends a parent loop instead of running on", () => {
    const items = [item(2, 1), item(3, 2), item(2, 3), item(1, 3)];

    assert.deepEqual(nestChildItems(1, items).map((found) => found.adoId), [2, 3]);
  });
});
