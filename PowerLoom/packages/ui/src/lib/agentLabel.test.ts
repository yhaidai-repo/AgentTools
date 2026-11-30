import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AgentTag } from "../components/AgentTag";
import { agentLabelOf } from "./agentLabel";

const AGENTS = [{ id: "better-research", label: "Research" }, { id: "better-review", label: "Review", color: "#336699" }, { id: "no-label" }];

describe("an agent's name for a person", () => {
  it("is its label, and its id for an agent that is not configured or has no label", () => {
    assert.equal(agentLabelOf(AGENTS, "better-research"), "Research");
    assert.equal(agentLabelOf(AGENTS, "no-label"), "no-label");
    assert.equal(agentLabelOf(AGENTS, "retired-agent"), "retired-agent");
    assert.equal(agentLabelOf([], "better-review"), "better-review");
  });

  it("is what the run pages' agent tag shows, with the id only as its hover text", () => {
    const markup = renderToStaticMarkup(createElement(AgentTag, { agent: "better-review", palette: AGENTS }));

    assert.match(markup, />Review</);
    assert.match(markup, /title="better-review"/);
    assert.doesNotMatch(markup, />better-review</);
  });
});
