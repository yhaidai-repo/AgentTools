import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FlowAgent } from "@/models/FlowAgent";
import { matchingAgents } from "./agentSearch";

function agent(id: string, label: string, enabled = true): FlowAgent {
  return { id, label, description: "", enabled, handles: [id], canAssign: [] };
}

const agents = [agent("research", "Research"), agent("refinement", "Refinement", false), agent("coding", "Coder")];

describe("the agent panel's search", () => {
  it("matches the label or the id, ignoring case", () => {
    assert.deepEqual(matchingAgents(agents, "RE").map((match) => match.id), ["research", "refinement"]);
    assert.deepEqual(matchingAgents(agents, "coder").map((match) => match.id), ["coding"]);
    assert.deepEqual(matchingAgents(agents, " coding ").map((match) => match.id), ["coding"]);
  });

  it("keeps paused agents in the matches", () => {
    assert.deepEqual(matchingAgents(agents, "refine").map((match) => [match.id, match.enabled]), [["refinement", false]]);
  });

  it("shows every agent for a blank query and none for a miss", () => {
    assert.equal(matchingAgents(agents, "  ").length, 3);
    assert.deepEqual(matchingAgents(agents, "zzz"), []);
  });
});
