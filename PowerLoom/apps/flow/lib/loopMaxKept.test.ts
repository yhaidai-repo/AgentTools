import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FlowEdge } from "@/models/FlowDefinition";
import { withLoopMaxKept } from "./loopMaxKept";

const edge = (id: string, source: string, target: string, loopMax?: number): FlowEdge => ({ id, source, target, type: "flow", data: { kind: "optional", ...(loopMax === undefined ? {} : { loopMax }) } });

describe("withLoopMaxKept", () => {
  it("leaves the edges as they are when every closing call has its number and no other has one", () => {
    const edges = [edge("p/e1", "a", "b"), edge("p/e2", "b", "a", 5)];

    assert.equal(withLoopMaxKept(edges, new Set(["p/e2"]), new Map()), edges);
  });

  it("gives a call drawn again between the same two cards the number the loop had", () => {
    const remembered = new Map<string, number>();

    withLoopMaxKept([edge("p/e2", "b", "a", 5)], new Set(["p/e2"]), remembered);

    const redrawn = withLoopMaxKept([edge("p/e9", "b", "a")], new Set(["p/e9"]), remembered);

    assert.equal(redrawn[0].data?.loopMax, 5);
  });

  it("gives a call that closes no loop any more its number up, and gives it back when it closes the loop again", () => {
    const remembered = new Map<string, number>();
    const closing = [edge("p/e2", "b", "a", 5)];

    withLoopMaxKept(closing, new Set(["p/e2"]), remembered);

    const open = withLoopMaxKept(closing, new Set(), remembered);
    const again = withLoopMaxKept(open, new Set(["p/e2"]), remembered);

    assert.equal("loopMax" in (open[0].data ?? {}), false);
    assert.equal(again[0].data?.loopMax, 5);
  });

  it("keeps a number per pair of cards: another loop's call is not given it", () => {
    const remembered = new Map<string, number>([["b>a", 5]]);
    const other = withLoopMaxKept([edge("p/e3", "d", "c")], new Set(["p/e3"]), remembered);

    assert.equal(other[0].data?.loopMax, undefined);
  });
});
