import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { FactProposalView } from "@powerloom/core/src/facts/factProposalView";
import { FactProposalActions } from "./FactProposalActions";
import { FactProposalComment } from "./FactProposalComment";

const PROPOSAL: FactProposalView = { project: "shop", kind: "known-issue", registers: ["Add as known issue", "Add as fact", "Add as open question"], recommended: "Add as known issue" };

const render = (proposal: FactProposalView) => renderToStaticMarkup(createElement(FactProposalActions, { proposal, disabled: false }));

describe("FactProposalActions", () => {
  it("puts the suggested register first and filled, the others outlined, and Reject last", () => {
    const html = render(PROPOSAL);
    const labels = [...html.matchAll(/<button[^>]*>(Add as [a-z ]+|Reject)/g)].map((match) => match[1]);

    assert.deepEqual(labels, ["Add as known issue", "Add as fact", "Add as open question", "Reject"]);
    assert.equal(html.split("<button").filter((button) => button.includes('class="secondary"')).length, 2);
  });

  it("marks exactly one button as Suggested", () => {
    const html = render(PROPOSAL);

    assert.equal(html.split("Suggested").length - 1, 1);
    assert.match(html, /<button[^>]*>Add as known issue<small class="suggested">Suggested<\/small><\/button>/);
  });

  it("marks none when the proposal suggests none", () => {
    assert.doesNotMatch(render({ ...PROPOSAL, recommended: null }), /Suggested/);
  });

  it("names the register file on each register button's hover", () => {
    const html = render(PROPOSAL);

    assert.match(html, /title="Adds it to shop\/shop-known-issues\.md"/);
    assert.match(html, /title="Adds it to shop\/shop-facts\.md"/);
    assert.match(html, /title="Adds it to shop\/shop-open-questions\.md"/);
  });

  it("makes Reject a quiet button that submits without validating, and offers no Other button", () => {
    const html = render(PROPOSAL);

    assert.match(html, /<button[^>]*class="quiet" formNoValidate=""[^>]*>Reject<\/button>/);
    assert.doesNotMatch(html, /Other \(use my comment\)/);
  });

  it("shows an old proposal's Accept as its one register", () => {
    const html = render({ project: "shop", kind: "fact", registers: ["Accept"], recommended: null });

    assert.match(html, /<button[^>]*title="Adds it to shop\/shop-facts\.md" class="secondary"[^>]*>Accept<\/button>/);
  });
});

describe("FactProposalComment", () => {
  it("keeps the comment in a collapsed disclosure that posts as the resolution", () => {
    const html = renderToStaticMarkup(createElement(FactProposalComment));

    assert.match(html, /<details[^>]*><summary>Add a comment \(optional\)<\/summary><textarea name="resolution"/);
    assert.doesNotMatch(html, /<details[^>]*open/);
  });
});
