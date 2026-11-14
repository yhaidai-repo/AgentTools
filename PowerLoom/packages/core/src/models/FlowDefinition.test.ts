import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { agentNodesOf, flowDefinitionProblems, flowDefinitionSchema, isOptionalOnly, startNodesOf, type FlowDefinition } from "./FlowDefinition";

const plan = { id: "plan", type: "agent", agent: "planner", kind: "planning", title: "{kind} for {flow}", position: { x: 320, y: 80 } } as const;
const build = { id: "build", type: "agent", agent: "builder", kind: "implementation", title: "Build it", runs: 3, position: { x: 600, y: 80 } } as const;

function flow(edges: FlowDefinition["edges"], nodes: FlowDefinition["nodes"] = [plan, build]): FlowDefinition {
  return { nodes, edges };
}

// The contract PowerLoom's FlowDefinitionRules mirror (phase 1 of the flow design, 2026-11-03).
describe("a flow definition", () => {
  it("parses the agent nodes and the edges, with runs optional", () => {
    const parsed = flowDefinitionSchema.parse(flow([{ id: "e1", from: "plan", to: "build", kind: "optional" }]));

    assert.deepEqual(parsed.nodes.map((node) => node.id), ["plan", "build"]);
    assert.deepEqual(agentNodesOf(parsed).map((node) => [node.agent, node.kind, node.runs]), [["planner", "planning", undefined], ["builder", "implementation", 3]]);
    assert.deepEqual(parsed.edges.map((edge) => edge.kind), ["optional"]);
  });

  it("needs at least one agent node, and unique node ids", () => {
    assert.deepEqual(flowDefinitionProblems(flow([], [])), ["A flow needs at least one agent node."]);
    assert.equal(flowDefinitionSchema.safeParse(flow([], [])).success, false);
    assert.deepEqual(flowDefinitionProblems(flow([], [plan, { ...build, id: "plan" }])), ['Node id "plan" is used twice.']);
  });

  it("may name the sync event that starts it, which must be a known one, and the start nodes are the ones no required edge leads into", () => {
    const chain = flow([{ id: "e1", from: "plan", to: "build", kind: "required" }]);
    const optionalOnly = flow([{ id: "e1", from: "plan", to: "build", kind: "optional" }]);

    assert.deepEqual(flowDefinitionProblems(chain, "pr.newComment"), []);
    assert.deepEqual(flowDefinitionProblems(chain, null), []);
    assert.deepEqual(flowDefinitionProblems(chain, "pr.merged"), ["Trigger \"pr.merged\" isn't one of: ado.newBug, ado.newPbi, pr.assigned, pr.newComment, mail.new, vault.newDraft."]);
    assert.deepEqual(flowDefinitionProblems(chain, "mail.new"), []);
    assert.deepEqual(startNodesOf(chain).map((node) => node.id), ["plan"]);
    assert.deepEqual(startNodesOf(optionalOnly).map((node) => node.id), ["plan"]);
    assert.deepEqual(startNodesOf(flow([], [plan, build])).map((node) => node.id), ["plan", "build"]);
  });

  it("has no trigger node: a node of type trigger is refused", () => {
    const trigger = { id: "trigger", type: "trigger", position: { x: 40, y: 160 } } as unknown as FlowDefinition["nodes"][number];

    assert.equal(flowDefinitionSchema.safeParse(flow([], [trigger, plan, build])).success, false);
  });

  it("refuses an edge to a node that isn't there or to itself, and an edge id used twice", () => {
    assert.deepEqual(flowDefinitionProblems(flow([{ id: "e1", from: "plan", to: "nowhere", kind: "required" }])), ['Edge "e1" goes from "plan" to "nowhere", but there is no such node.']);
    assert.deepEqual(flowDefinitionProblems(flow([{ id: "e1", from: "plan", to: "plan", kind: "required" }])), ['Edge "e1" connects "plan" to itself.']);
    assert.deepEqual(flowDefinitionProblems(flow([{ id: "e1", from: "plan", to: "build", kind: "required" }, { id: "e1", from: "build", to: "plan", kind: "optional" }])), ['Edge id "e1" is used twice.']);
  });

  it("refuses a cycle through required edges but allows one through an optional edge", () => {
    const required = flow([{ id: "e2", from: "plan", to: "build", kind: "required" }, { id: "e3", from: "build", to: "plan", kind: "required" }]);
    const optional = flow([{ id: "e2", from: "plan", to: "build", kind: "required" }, { id: "e3", from: "build", to: "plan", kind: "optional" }]);

    assert.deepEqual(flowDefinitionProblems(required), ['Required edges form a cycle through "plan".']);
    assert.deepEqual(flowDefinitionProblems(optional), []);
    assert.equal(flowDefinitionSchema.safeParse(required).success, false);
    assert.equal(flowDefinitionSchema.safeParse(optional).success, true);
  });

  it("refuses a required edge out of a node that only optional edges lead into, and allows one out of a node nothing or a required edge feeds", () => {
    const review = { id: "review", type: "agent", agent: "reviewer", kind: "review", title: "Review it", position: { x: 880, y: 80 } } as const;
    const nodes = [plan, build, review];
    const optionalOnly = flow([{ id: "e2", from: "plan", to: "build", kind: "optional" }, { id: "e3", from: "build", to: "review", kind: "required" }], nodes);
    const fedByRequired = flow([{ id: "e2", from: "plan", to: "build", kind: "required" }, { id: "e3", from: "plan", to: "build", kind: "optional" }, { id: "e4", from: "build", to: "review", kind: "required" }], nodes);
    const fedByNothing = flow([{ id: "e3", from: "build", to: "review", kind: "required" }], nodes);
    const optionalOnwards = flow([{ id: "e2", from: "plan", to: "build", kind: "optional" }, { id: "e3", from: "build", to: "review", kind: "optional" }], nodes);

    assert.deepEqual(flowDefinitionProblems(optionalOnly), [`Edge "e3": "review" can't wait for "build", which only optional edges lead into (its task may never be created).`]);
    assert.equal(flowDefinitionSchema.safeParse(optionalOnly).success, false);
    assert.deepEqual(flowDefinitionProblems(fedByRequired), []);
    assert.deepEqual(flowDefinitionProblems(fedByNothing), []);
    assert.deepEqual(flowDefinitionProblems(optionalOnwards), []);
  });

  it("ignores an optional back-edge from a downstream node: the hand-back loop starts at its first node and may have required edges out of it", () => {
    const loop = flow([{ id: "e2", from: "plan", to: "build", kind: "required" }, { id: "e3", from: "build", to: "plan", kind: "optional" }]);

    assert.equal(isOptionalOnly(loop, "plan"), false);
    assert.deepEqual(flowDefinitionProblems(loop), []);
  });

  it("keeps a node fed only by an optional edge from a node that is not downstream optional-only", () => {
    const refinement = { ...plan, id: "refinement" };
    const research = { ...build, id: "research" };
    const unrelated = flow([{ id: "e1", from: "refinement", to: "research", kind: "optional" }], [refinement, research]);
    const branch = flow([{ id: "e1", from: "plan", to: "build", kind: "required" }, { id: "e2", from: "refinement", to: "research", kind: "optional" }, { id: "e3", from: "build", to: "plan", kind: "optional" }], [plan, build, refinement, research]);

    assert.equal(isOptionalOnly(unrelated, "research"), true);
    assert.equal(isOptionalOnly(unrelated, "refinement"), false);
    assert.equal(isOptionalOnly(branch, "research"), true);
    assert.equal(isOptionalOnly(branch, "plan"), false);
  });

  it("refuses an agent node without agent, kind or title, and runs below 1", () => {
    assert.equal(flowDefinitionSchema.safeParse(flow([], [{ ...plan, agent: "" }])).success, false);
    assert.equal(flowDefinitionSchema.safeParse(flow([], [{ ...plan, kind: " " }])).success, false);
    assert.equal(flowDefinitionSchema.safeParse(flow([], [{ ...plan, title: "" }])).success, false);
    assert.equal(flowDefinitionSchema.safeParse(flow([], [{ ...build, runs: 0 }])).success, false);
  });
});
