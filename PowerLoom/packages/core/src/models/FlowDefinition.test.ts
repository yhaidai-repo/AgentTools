import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { agentNodesOf, flowApprovalOf, flowDefinitionProblems, flowDefinitionSchema, isOptionalOnly, startNodesOf, type FlowDefinition } from "./FlowDefinition";
import { flowKindOf } from "./FlowKind";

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
    assert.deepEqual(flowDefinitionProblems(chain, "pr.merged"), ["Trigger \"pr.merged\" isn't one of: ado.newBug, ado.newPbi, pr.assigned, pr.newComment, mail.new, vault.newDraft, schedule."]);
    assert.deepEqual(flowDefinitionProblems(chain, "mail.new"), []);
    assert.deepEqual(flowDefinitionProblems(chain, "schedule"), []);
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

const coordinate = { id: "coordinate", type: "agent", agent: "coordinator", kind: "coordination", title: "Coordinate {flow}", entry: true, position: { x: 880, y: 80 } } as const;

function orchestrated(edges: FlowDefinition["edges"], nodes: FlowDefinition["nodes"] = [plan, build, coordinate]): FlowDefinition {
  return { kind: "orchestrated", nodes, edges };
}

// Stage 3b: the edges of an orchestrated flow are what its one entry node (the Coordinator) may call. An edge's `maxCalls` and `mode`
// are earlier versions' call settings, ignored. The backend's FlowDefinitionRules and FlowGraph word and apply these rules the same way.
describe("an orchestrated flow definition", () => {
  it("keeps its kind, its entry and the call settings an edge was saved with through the schema, and adds none to a flow without them", () => {
    const definition = orchestrated([
      { id: "e1", from: "coordinate", to: "plan", kind: "optional", maxCalls: 1, mode: "live" },
      { id: "e2", from: "coordinate", to: "build", kind: "optional", maxCalls: 7, mode: "task" },
      { id: "e3", from: "coordinate", to: "build", kind: "required" },
    ]);
    const fixed = flow([{ id: "e1", from: "plan", to: "build", kind: "required" }]);

    assert.deepEqual(flowDefinitionSchema.parse(definition), definition);
    assert.deepEqual(flowDefinitionSchema.parse(fixed), fixed);
  });

  it("refuses one with no entry, with two entries or with an edge into its entry, in the API's words", () => {
    const intoEntry = orchestrated([{ id: "e1", from: "coordinate", to: "plan", kind: "optional" }, { id: "e2", from: "plan", to: "coordinate", kind: "optional" }]);

    assert.deepEqual(flowDefinitionProblems(orchestrated([], [plan, build])), ["An orchestrated flow needs an entry node (its Coordinator): mark one node as the entry."]);
    assert.deepEqual(flowDefinitionProblems(orchestrated([], [{ ...plan, entry: true }, build, coordinate])), ['An orchestrated flow has exactly one entry node, but 2 are marked: "plan", "coordinate".']);
    assert.deepEqual(flowDefinitionProblems(intoEntry), ['Edge "e2" leads into the entry node "coordinate"; nothing calls the entry of an orchestrated flow.']);
    assert.equal(flowDefinitionSchema.safeParse(orchestrated([], [plan, build])).success, false);
  });

  it("keeps the fixed order rules for a flow without a kind and one saved as fixed, and applies none of them to an orchestrated one", () => {
    const cycle: FlowDefinition["edges"] = [{ id: "e1", from: "plan", to: "build", kind: "required" }, { id: "e2", from: "build", to: "plan", kind: "required" }];
    const waiting: FlowDefinition["edges"] = [{ id: "e1", from: "coordinate", to: "plan", kind: "optional" }, { id: "e2", from: "plan", to: "build", kind: "required" }];
    const circle: FlowDefinition["edges"] = [{ id: "e1", from: "plan", to: "build", kind: "optional" }, { id: "e2", from: "build", to: "plan", kind: "optional" }];

    assert.deepEqual(flowDefinitionProblems(flow(cycle)), ['Required edges form a cycle through "plan".']);
    assert.deepEqual(flowDefinitionProblems({ ...flow(cycle), kind: "fixed" }), ['Required edges form a cycle through "plan".']);
    assert.deepEqual(flowDefinitionProblems({ ...orchestrated(waiting), kind: "fixed" }), [`Edge "e2": "build" can't wait for "plan", which only optional edges lead into (its task may never be created).`]);
    assert.notDeepEqual(flowDefinitionProblems(flow(circle, [plan, build, coordinate])), []);
    assert.deepEqual(flowDefinitionProblems(orchestrated(cycle)), []);
    assert.deepEqual(flowDefinitionProblems(orchestrated(waiting)), []);
    assert.deepEqual(flowDefinitionProblems(orchestrated(circle)), []);
  });

  it("starts with its entry only, wherever it is on the canvas, and with no node in place of a missing or doubled entry", () => {
    const edges: FlowDefinition["edges"] = [{ id: "e1", from: "coordinate", to: "plan", kind: "required" }];

    assert.deepEqual(startNodesOf(orchestrated(edges)).map((node) => node.id), ["coordinate"]);
    assert.deepEqual(startNodesOf(orchestrated([])).map((node) => node.id), ["coordinate"]);
    assert.deepEqual(startNodesOf(orchestrated([], [plan, build])), []);
    assert.deepEqual(startNodesOf(orchestrated([], [{ ...plan, entry: true }, build, coordinate])), []);
    assert.deepEqual(startNodesOf({ ...orchestrated(edges), kind: "fixed" }).map((node) => node.id), ["build", "coordinate"]);
    assert.deepEqual(startNodesOf(flow([], [plan, build, coordinate])).map((node) => node.id), ["plan", "build", "coordinate"]);
  });

  it("refuses an unknown kind, and ignores whatever call limit and mode an edge was saved with, of the types the API reads", () => {
    const accepts = (settings: Partial<FlowDefinition["edges"][number]>) => flowDefinitionSchema.safeParse(orchestrated([{ id: "e1", from: "coordinate", to: "plan", kind: "optional", ...settings }])).success;

    assert.equal(flowDefinitionSchema.safeParse({ ...orchestrated([]), kind: "parallel" }).success, false);
    assert.deepEqual(["live", "task", "batch"].map((mode) => accepts({ mode })), [true, true, true]);
    assert.deepEqual([0, -1, 1, 7, 2_147_483_647].map((maxCalls) => accepts({ maxCalls })), [true, true, true, true, true]);
    assert.deepEqual([1.5, 2_147_483_648].map((maxCalls) => accepts({ maxCalls })), [false, false]);
  });
});

// A definition as the API stores it in a flow or an execution row (FlowJson: camelCase, no null), read the way readFlow and
// readExecutionSnapshot read it, through the schema.
describe("a stored definition read back", () => {
  it("reads a snapshot saved before kinds as fixed, with its order, loop and start nodes as before, like one saved as fixed", () => {
    const stored = {
      nodes: [
        { id: "plan", type: "agent", agent: "planner", kind: "planning", title: "Plan {flow}", runs: 1, position: { x: 0, y: 0 } },
        { id: "build", type: "agent", agent: "builder", kind: "implementation", title: "Build {flow}", runs: 2, position: { x: 300, y: 0 } },
      ],
      edges: [{ id: "e1", from: "plan", to: "build", kind: "required" }, { id: "e2", from: "build", to: "plan", kind: "optional" }],
      approval: "ask",
      loops: [{ closingEdge: "e2", max: 3, nodes: ["plan", "build"], entry: "plan" }],
    };
    const omitted = flowDefinitionSchema.parse(stored);
    const explicit = flowDefinitionSchema.parse({ ...stored, kind: "fixed" });

    assert.deepEqual(omitted, stored);
    assert.deepEqual(explicit, { ...stored, kind: "fixed" });
    assert.deepEqual([flowKindOf(omitted), flowKindOf(explicit)], ["fixed", "fixed"]);
    assert.deepEqual([startNodesOf(omitted).map((node) => node.id), startNodesOf(explicit).map((node) => node.id)], [["plan"], ["plan"]]);
    assert.deepEqual([flowDefinitionProblems(omitted), flowDefinitionProblems(explicit)], [[], []]);
  });

  it("reads a definition whose edges were saved with an approval, dropping it, so the flow's mode alone is left", () => {
    const edges = [
      { id: "e1", from: "coordinate", to: "plan", kind: "optional" },
      { id: "e2", from: "coordinate", to: "build", kind: "optional" },
    ];
    const earlier = { kind: "orchestrated", approval: "auto", nodes: [plan, build, coordinate], edges: [{ ...edges[0], approval: "ask" }, { ...edges[1], approval: "anything" }] };

    const definition = flowDefinitionSchema.parse(earlier);

    assert.deepEqual(definition, { ...earlier, edges });
    assert.equal(flowApprovalOf(definition), "auto");
  });

  it("reads an orchestrated snapshot saved with call settings twice, every edge kept apart and nothing written in", () => {
    const stored = {
      kind: "orchestrated",
      nodes: [plan, build, { ...build, id: "review" }, coordinate],
      edges: [
        { id: "e1", from: "coordinate", to: "plan", kind: "optional", maxCalls: 1, mode: "live" },
        { id: "e2", from: "coordinate", to: "build", kind: "optional", maxCalls: 7, mode: "task" },
        { id: "e3", from: "coordinate", to: "review", kind: "optional", maxCalls: 7, mode: "task" },
        { id: "e4", from: "coordinate", to: "review", kind: "required" },
      ],
      approval: "auto",
    };
    const first = flowDefinitionSchema.parse(stored);
    const second = flowDefinitionSchema.parse(JSON.parse(JSON.stringify(first)));

    assert.deepEqual(first, stored);
    assert.deepEqual(second, stored);
    assert.equal(flowKindOf(second), "orchestrated");
    assert.deepEqual(startNodesOf(second).map((node) => node.id), ["coordinate"]);
  });
});
