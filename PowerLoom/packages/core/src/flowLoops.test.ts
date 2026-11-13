import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { callRound, detectedLoopsOf, flowLoopsOf, flowTaskKey, isLastRoundDecider, isLoopProblem, loopCallOf, loopOfNode, roundOfData, roundOfKey, storedLoopsOf } from "./flowLoops";
import { flowDefinitionProblems, flowDefinitionSchema, type FlowDefinition, type FlowEdge } from "./models/FlowDefinition";

const at = { x: 0, y: 0 };

function node(id: string) {
  return { id, type: "agent" as const, agent: `agent-${id}`, kind: id, title: "{kind}", position: at };
}

function edge(id: string, from: string, to: string, kind: FlowEdge["kind"] = "required"): FlowEdge {
  return { id, from, to, kind };
}

function flow(ids: string[], edges: FlowEdge[], loops?: FlowDefinition["loops"]): FlowDefinition {
  return { nodes: ids.map(node), edges, ...(loops ? { loops } : {}) };
}

// develop → review (required); review → develop (optional, goes another round); review → release (optional, after the loop).
const developReview = flow(["develop", "review", "release"], [edge("e1", "develop", "review"), edge("e2", "review", "develop", "optional"), edge("e3", "review", "release", "optional")], [{ closingEdge: "e2" }]);

// The same cases as the backend's FlowLoopRulesTests.
describe("flowLoopsOf", () => {
  it("finds develop and review as a loop entered at develop, three rounds by default", () => {
    assert.deepEqual(flowLoopsOf(developReview), { loops: [{ nodes: ["develop", "review"], entry: "develop", closingEdge: "e2", decider: "review", max: 3 }], problem: null });
    assert.equal(loopOfNode(developReview, "release"), null);
    assert.equal(loopOfNode(developReview, "review")?.entry, "develop");
  });

  it("lists the nodes from the entry, where a call from outside leads in", () => {
    const definition = flow(["plan", "review", "develop", "test"], [edge("e1", "plan", "develop"), edge("e2", "develop", "test"), edge("e3", "test", "review"), edge("e4", "review", "develop", "optional")]);

    assert.deepEqual(detectedLoopsOf(definition).map((loop) => [loop.nodes, loop.entry, loop.decider]), [[["develop", "test", "review"], "develop", "review"]]);
  });

  it("holds the loops the definition names, with the maximum it gave found by the closing edge's id; one saved without loops has none", () => {
    const named = { ...developReview, loops: [{ closingEdge: "e2", max: 5 }, { closingEdge: "gone", max: 9 }] };

    assert.deepEqual(storedLoopsOf(named).map((loop) => [loop.closingEdge, loop.max]), [["e2", 5]]);
    assert.equal(storedLoopsOf(developReview)[0].max, 3);
    assert.deepEqual(storedLoopsOf({ ...developReview, loops: undefined }), []);
    assert.equal(detectedLoopsOf({ ...developReview, loops: undefined }).length, 1);
    assert.equal(loopOfNode({ ...developReview, loops: undefined }, "review"), null);
    assert.deepEqual(callRound({ ...developReview, loops: undefined }, "review", "develop", 9), { round: null, refusal: null });
  });

  it("finds two separate loops, each with its own maximum", () => {
    const definition = flow(["a", "b", "c", "d"], [edge("e1", "a", "b"), edge("e2", "b", "a", "optional"), edge("e3", "b", "c", "optional"), edge("e4", "c", "d"), edge("e5", "d", "c", "optional")], [{ closingEdge: "e5", max: 2 }]);

    assert.deepEqual(detectedLoopsOf(definition).map((loop) => [loop.entry, loop.max]), [["a", 3], ["c", 2]]);
  });

  it("refuses a circle with two ways in, naming them", () => {
    const definition = flow(["develop", "review"], [edge("e1", "develop", "review", "optional"), edge("e2", "review", "develop", "optional")]);

    assert.equal(flowLoopsOf(definition).problem, 'The loop through "develop", "review" has more than one way in ("develop", "review"); make its first call required so it is entered at one node.');
    assert.deepEqual(detectedLoopsOf(definition), []);
  });

  it("refuses overlapping or nested cycles, naming the nodes", () => {
    const definition = flow(["plan", "develop", "review", "test"], [edge("e0", "plan", "develop"), edge("e1", "develop", "review"), edge("e2", "review", "develop", "optional"), edge("e3", "review", "test"), edge("e4", "test", "develop", "optional")]);

    assert.equal(flowLoopsOf(definition).problem, 'Nodes "develop", "review", "test" form cycles that overlap or nest; a loop must be one circle of calls that shares no node with another.');
  });

  it("refuses a required call from a loop's node to a node outside it: exits must be optional", () => {
    const definition = flow(["develop", "review", "release"], [edge("e1", "develop", "review"), edge("e2", "review", "develop", "optional"), edge("e3", "review", "release")]);

    assert.equal(flowLoopsOf(definition).problem, 'Edge "e3": the call from "review" to "release" leaves a loop, so it must be optional (the agent decides when to leave).');
    assert.equal(flowLoopsOf(developReview).problem, null);
  });

  it("refuses a call back that isn't optional and a maximum outside 1 to 20", () => {
    const required = flow(["plan", "develop", "review"], [edge("e0", "plan", "develop"), edge("e1", "develop", "review"), edge("e2", "review", "develop")]);

    assert.equal(flowLoopsOf(required).problem, 'Edge "e2": the call from "review" back to "develop" closes a loop, so it must be optional (the agent of "review" decides whether to go another round).');
    assert.equal(flowLoopsOf({ ...developReview, loops: [{ closingEdge: "e2", max: 0 }] }).problem, 'The loop through "develop", "review": the maximum rounds (passes through the loop in total) is a whole number from 1 to 20 (got 0).');
    assert.equal(flowLoopsOf({ ...developReview, loops: [{ closingEdge: "e2", max: 21 }] }).problem, 'The loop through "develop", "review": the maximum rounds (passes through the loop in total) is a whole number from 1 to 20 (got 21).');
  });
});

describe("the save rules for loops", () => {
  it("accepts a loop, refuses what flowLoopsOf refuses with the same message, and says the all-required cycle as before", () => {
    const twoWays = flow(["develop", "review"], [edge("e1", "develop", "review", "optional"), edge("e2", "review", "develop", "optional")]);
    const allRequired = flow(["develop", "review"], [edge("e1", "develop", "review"), edge("e2", "review", "develop")]);

    assert.deepEqual(flowDefinitionProblems(developReview), []);
    assert.deepEqual(flowDefinitionProblems(twoWays), [flowLoopsOf(twoWays).problem]);
    assert.deepEqual(flowDefinitionProblems(allRequired), ['Required edges form a cycle through "develop".']);
    assert.deepEqual(flowDefinitionProblems({ ...developReview, loops: [{ closingEdge: "e2", max: 99 }] }).length, 1);
  });

  it("parses and keeps the loops a definition holds, and refuses a maximum outside 1 to 20", () => {
    const parsed = flowDefinitionSchema.parse({ ...developReview, loops: [{ closingEdge: "e2", max: 4 }] });

    assert.deepEqual(parsed.loops, [{ closingEdge: "e2", max: 4 }]);
    assert.equal(flowDefinitionSchema.safeParse({ ...developReview, loops: [{ closingEdge: "e2", max: 21 }] }).success, false);
    assert.equal(flowDefinitionSchema.safeParse(developReview).success, true);
  });
});

describe("task keys and rounds", () => {
  it("keeps the plain key for round one and adds the round after", () => {
    assert.deepEqual([flowTaskKey("FX-1", "develop"), flowTaskKey("FX-1", "develop", 1), flowTaskKey("FX-1", "develop", 2), flowTaskKey("FX-1", "develop", 10)], ["FX-1:develop", "FX-1:develop", "FX-1:develop:r2", "FX-1:develop:r10"]);
    assert.deepEqual(["FX-1:develop", "FX-1:develop:r2", "FX-1:develop:r10", "FX-1:review", "FX-1:develop:r1", "FX-1:develop:r02", null].map((key) => roundOfKey(key, "FX-1", "develop")), [1, 2, 10, null, null, null, null]);
    assert.deepEqual([roundOfData({ flowRound: 3 }), roundOfData({}), roundOfData(null), roundOfData({ flowRound: "2" })], [3, 1, 1, 1]);
  });
});

describe("loopCallOf", () => {
  it("tells the call that goes another round from the one that leaves the loop, and a call inside it or from outside from neither", () => {
    assert.deepEqual([loopCallOf(developReview, "review", "develop"), loopCallOf(developReview, "review", "release"), loopCallOf(developReview, "develop", "review"), loopCallOf(developReview, "release", "review")], ["back", "on", null, null]);
  });
});

describe("callRound", () => {
  it("makes the next round for the call that closes the loop and the same round for another call inside it", () => {
    assert.deepEqual(callRound(developReview, "review", "develop", 1), { round: 2, refusal: null });
    assert.deepEqual(callRound(developReview, "review", "develop", 2), { round: 3, refusal: null });
    assert.deepEqual(callRound(developReview, "develop", "review", 2), { round: 2, refusal: null });
  });

  it("counts max as passes in total: max 3 allows two hand-backs, the third is refused", () => {
    const handBacks = [1, 2, 3].map((senderRound) => callRound(developReview, "review", "develop", senderRound).round);

    assert.deepEqual(handBacks, [2, 3, null]);
  });

  it("refuses the call that closes the loop past the maximum, with a readable message", () => {
    assert.deepEqual(callRound(developReview, "review", "develop", 3), {
      round: null,
      refusal: 'The loop through "develop", "review" is at its last round (3 of 3): "review" can\'t hand back to "develop". Hand on to the step after the loop, or stop.',
    });
    assert.equal(callRound({ ...developReview, loops: [{ closingEdge: "e2", max: 1 }] }, "review", "develop", 1).round, null);
  });

  it("allows a call to a node outside the loop in any round, and a call into the loop from outside starts round one", () => {
    assert.deepEqual(callRound(developReview, "review", "release", 3), { round: null, refusal: null });

    const entered = flow(["plan", "develop", "review"], [edge("e0", "plan", "develop"), edge("e1", "develop", "review"), edge("e2", "review", "develop", "optional")], [{ closingEdge: "e2" }]);

    assert.deepEqual(callRound(entered, "plan", "develop", 1), { round: 1, refusal: null });
  });

  it("names the last-round decider: only the loop's closing agent in its last round", () => {
    const [loop] = storedLoopsOf(developReview);

    assert.deepEqual([isLastRoundDecider(loop, "review", 3), isLastRoundDecider(loop, "review", 2), isLastRoundDecider(loop, "develop", 3)], [true, false, false]);
  });
});

describe("isLoopProblem", () => {
  it("recognises every message the loop rules give, and no other problem", () => {
    const twoWays = flow(["develop", "review"], [edge("e1", "develop", "review", "optional"), edge("e2", "review", "develop", "optional")]);
    const overlapping = flow(["plan", "develop", "review", "test"], [edge("e0", "plan", "develop"), edge("e1", "develop", "review"), edge("e2", "review", "develop", "optional"), edge("e3", "review", "test"), edge("e4", "test", "develop", "optional")]);
    const required = flow(["plan", "develop", "review"], [edge("e0", "plan", "develop"), edge("e1", "develop", "review"), edge("e2", "review", "develop")]);
    const exit = flow(["develop", "review", "release"], [edge("e1", "develop", "review"), edge("e2", "review", "develop", "optional"), edge("e3", "review", "release")]);
    const range = { ...developReview, loops: [{ closingEdge: "e2", max: 25 }] };
    const messages = [twoWays, overlapping, required, exit, range].map((definition) => flowLoopsOf(definition).problem as string);
    const cycle = flowDefinitionProblems(flow(["develop", "review"], [edge("e1", "develop", "review"), edge("e2", "review", "develop")]))[0];

    assert.equal(messages.every((message) => typeof message === "string"), true);
    assert.deepEqual([...messages, cycle].map(isLoopProblem), [true, true, true, true, true, true]);
    assert.deepEqual(["Give the pipeline a name.", 'Vault work already has a flow named "Loop".', 'Node id "a" is used twice.', "A loop of luck", 'Edge "e1" connects "a" to itself.'].map(isLoopProblem), [false, false, false, false, false]);
  });
});
