import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FlowLoopRounds } from "@powerloom/core/src/models/FlowLoopRounds";
import type { SavedDefinition } from "@/models/FlowDefinition";
import { loopAgentOf, loopFactsOf } from "./loopFacts";

const loop = (extra: Partial<FlowLoopRounds> = {}): FlowLoopRounds => ({ entry: "develop", nodes: ["develop", "review"], closingEdge: "e2", round: 2, max: 3, stopReason: null, ...extra });

describe("loopFactsOf", () => {
  it("says the round of a loop that runs, with no name for the only loop", () => {
    const [fact] = loopFactsOf([loop()], (nodeId) => nodeId);

    assert.deepEqual([fact.text, fact.ended, fact.name], ["round 2 of 3", null, null]);
  });

  it("says why a loop ended: the limit in its last round, else that it exited", () => {
    assert.equal(loopFactsOf([loop({ round: 3, stopReason: "limit-reached" })], (nodeId) => nodeId)[0].ended, "loop limit reached");
    assert.equal(loopFactsOf([loop({ round: 1, stopReason: "exited" })], (nodeId) => nodeId)[0].ended, "exited");
  });

  it("says nothing for a loop whose first task doesn't exist yet", () => {
    assert.deepEqual(loopFactsOf([loop({ round: 0 })], (nodeId) => nodeId), []);
  });

  it("names each loop by the agent of its first card when the flow has several", () => {
    const facts = loopFactsOf([loop(), loop({ entry: "test", round: 1 })], (nodeId) => `agent of ${nodeId}`);

    assert.deepEqual(facts.map((fact) => [fact.name, fact.text]), [["agent of develop", "round 2 of 3"], ["agent of test", "round 1 of 3"]]);
  });

  it("explains the limit on hover", () => {
    assert.match(loopFactsOf([loop({ round: 3, stopReason: "limit-reached" })], (nodeId) => nodeId)[0].title, /pass 3 of at most 3.*could only hand on or stop/);
  });
});

describe("loopAgentOf", () => {
  const definition: SavedDefinition = { nodes: [{ id: "develop", type: "agent", agent: "dev", kind: "k", title: "t", position: { x: 0, y: 0 } }], edges: [] };

  it("names a node by its agent's label, else the agent's id, else the node's", () => {
    assert.equal(loopAgentOf(definition, new Map([["dev", "Developer"]]))("develop"), "Developer");
    assert.equal(loopAgentOf(definition, new Map())("develop"), "dev");
    assert.equal(loopAgentOf(definition, new Map())("gone"), "gone");
  });
});
