import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { stepTargetCards } from "../../lib/stepTargetCards";
import { ACTIONS, HREFS, OPTION_VIEW, REPOS_VIEW, STEPS } from "../../lib/stepTargetFixture";
import type { StepTargetCard } from "../../models/StepTargetCard";
import { StepTargetPanel } from "./StepTargetPanel";

Object.assign(globalThis, { React });

function render(cards: (StepTargetCard | null)[]): string {
  return renderToStaticMarkup(createElement(StepTargetPanel, { itemId: "HT-1", cards, actions: ACTIONS, onSaved: () => undefined }));
}

describe("StepTargetPanel", () => {
  it("starts a repos change from the proposed list, with Save repos and the page of the same change", () => {
    const html = render(stepTargetCards(STEPS, [REPOS_VIEW, null], HREFS));

    assert.match(html, /MobileApi/);
    assert.match(html, /Now: Api, Web/);
    assert.match(html, /Save repos/);
    assert.match(html, /href="\/go\/pbi-repos\/39657"[^>]*>or open it in PBI-39657 Repos/);
    assert.match(html, /name="itemId" value="HT-1"/);
    assert.match(html, /name="stepIndex" value="0"/);
  });

  it("starts an option from the proposed value and shows the current one once", () => {
    const html = render(stepTargetCards(STEPS, [null, OPTION_VIEW], HREFS));

    assert.match(html, /name="value"[^>]*value="25"/);
    assert.match(html, /Now: 15 · allowed 1–100/);
    assert.match(html, /Save option/);
    assert.equal(html.split("Now: 15").length - 1, 1);
  });

  it("gives an unavailable step its reason and the link, and no Save", () => {
    const cards = stepTargetCards(STEPS, [{ setting: "unavailable", stepIndex: 0, reason: "PBI-39657 is not in this vault." }, null], HREFS);
    const html = render(cards);

    assert.match(html, /PBI-39657 is not in this vault\./);
    assert.match(html, /Open PBI-39657 Repos/);
    assert.doesNotMatch(html, /Save|<form/);
  });

  it("gives a page step only its link", () => {
    const steps = [{ ...STEPS[0], target: { setting: "page" as const, page: "vault-repos" as const } }];
    const html = render(stepTargetCards(steps, [{ setting: "page", stepIndex: 0, page: "vault-repos", agentLabel: null }], HREFS));

    assert.match(html, /Open Configuration → Repos/);
    assert.doesNotMatch(html, /Save|<form/);
  });

  it("gives a budget both amounts, an empty one keeping the budget", () => {
    const view = { setting: "agent.budget" as const, stepIndex: 0, agentId: "better-refinement", agentLabel: "Better Refinement", current: { perRunUsd: 5, dailyUsd: 20 }, proposed: { perRunUsd: 8, dailyUsd: null } };
    const steps = [{ ...STEPS[1], target: { setting: "agent.budget" as const, agentId: "better-refinement", perRunUsd: 8, dailyUsd: null } }];
    const html = render(stepTargetCards(steps, [view], HREFS));

    assert.match(html, /name="perRunUsd" value="8"/);
    assert.match(html, /placeholder="20" name="dailyUsd"/);
    assert.match(html, /Save budgets/);
  });
});
