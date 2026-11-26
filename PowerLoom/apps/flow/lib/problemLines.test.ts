import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { namedProblems, problemLines, saveRefusalOf, singleProblem } from "./problemLines";

describe("problemLines", () => {
  it("splits a prettified error into one problem per line without the markers", () => {
    assert.deepEqual(problemLines("✖ Edge \"e1\" goes nowhere\n  → at nodes[1]\n\n✖ Name is required"), ["Edge \"e1\" goes nowhere", "at nodes[1]", "Name is required"]);
  });

  it("keeps a plain message as it is", () => {
    assert.deepEqual(problemLines("Flow FL-001 has a running execution; cancel it first."), ["Flow FL-001 has a running execution; cancel it first."]);
    assert.deepEqual(problemLines("   "), ["   "]);
  });
});

describe("singleProblem", () => {
  it("returns the message of a refusal that is one problem", () => {
    assert.equal(singleProblem("Flow FL-001 has a running execution; cancel it first."), "Flow FL-001 has a running execution; cancel it first.");
    assert.equal(singleProblem("✖ Name is required"), "Name is required");
  });

  it("returns null for a list of validation problems", () => {
    assert.equal(singleProblem("✖ Edge \"e1\" goes nowhere\n  → at nodes[1]\n\n✖ Name is required"), null);
  });
});

describe("namedProblems", () => {
  const cards = new Map([["agent-1", "Developer (planning)"], ["agent-2", "Reviewer (review)"]]);

  it("names the cards by what they show instead of the ids the definition holds", () => {
    assert.deepEqual(namedProblems(['The loop through "agent-1", "agent-2" has no way in.'], cards), ['The loop through "Developer (planning)", "Reviewer (review)" has no way in.']);
  });

  it("names a call by its cards: the edge's id is dropped", () => {
    assert.deepEqual(namedProblems(['Edge "e-xyz": the call from "agent-2" to "agent-1" leaves a loop, so it must be optional.'], cards), ['The call from "Reviewer (review)" to "Developer (planning)" leaves a loop, so it must be optional.']);
  });

  it("drops every edge id when several problems are joined in one text, by newlines or one after another", () => {
    const joined = 'Edge "e1": the call from "agent-1" to "agent-2" leaves a loop.\nEdge "e2": the call from "agent-2" back to "agent-1" closes a loop. Edge "e3": the call from "agent-1" to "agent-2" leaves a loop.';

    assert.deepEqual(namedProblems([joined], cards), ['The call from "Developer (planning)" to "Reviewer (review)" leaves a loop.', 'The call from "Reviewer (review)" back to "Developer (planning)" closes a loop. The call from "Developer (planning)" to "Reviewer (review)" leaves a loop.']);
  });

  it("leaves a quoted word that is no card as it is", () => {
    assert.deepEqual(namedProblems(['Vault "work" is gone.'], cards), ['Vault "work" is gone.']);
  });
});

describe("saveRefusalOf", () => {
  const cards = new Map([["agent-1", "Developer (planning)"], ["agent-2", "Reviewer (review)"]]);
  const leaves = 'Edge "e3": the call from "agent-2" to "agent-1" leaves a loop, so it must be optional (the agent decides when to leave).';

  it("keeps a single loop problem on the pipeline, naming the cards, and opens no notice", () => {
    assert.deepEqual(saveRefusalOf(leaves, cards), { problems: ['The call from "Reviewer (review)" to "Developer (planning)" leaves a loop, so it must be optional (the agent decides when to leave).'], notice: null });
    assert.deepEqual(saveRefusalOf(`✖ ${leaves}`, cards).notice, null);
  });

  it("shows a refusal that is one problem unrelated to the cards as a notice", () => {
    assert.deepEqual(saveRefusalOf("Flow FL-001 has a running execution; cancel it first.", cards), { problems: [], notice: "Flow FL-001 has a running execution; cancel it first." });
    assert.deepEqual(saveRefusalOf('Vault work already has a flow named "Loop".', cards).notice, 'Vault work already has a flow named "Loop".');
  });

  it("keeps a problem about an orchestrated flow's entry on the pipeline, naming the cards", () => {
    const missing = "An orchestrated flow needs an entry node (its Coordinator): mark one node as the entry.";
    const into = 'Edge "e3" leads into the entry node "agent-1"; nothing calls the entry of an orchestrated flow.';
    const two = 'An orchestrated flow has exactly one entry node, but 2 are marked: "agent-1", "agent-2".';

    assert.deepEqual(saveRefusalOf(missing, cards), { problems: [missing], notice: null });
    assert.deepEqual(saveRefusalOf(into, cards).problems, ['A connection leads into the entry node "Developer (planning)"; nothing calls the entry of an orchestrated flow.']);
    assert.deepEqual(saveRefusalOf(two, cards).problems, ['An orchestrated flow has exactly one entry node, but 2 are marked: "Developer (planning)", "Reviewer (review)".']);
  });

  it("shows a list of validation problems on the pipeline", () => {
    assert.deepEqual(saveRefusalOf("✖ Name is required\n✖ Node id \"a\" is used twice.", cards), { problems: ["Name is required", 'Node id "a" is used twice.'], notice: null });
  });
});
