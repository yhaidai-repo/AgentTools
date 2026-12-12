import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hasControlForEveryStep } from "./hasControlForEveryStep";
import { stepTargetCards } from "./stepTargetCards";
import { HREFS, OPTION_VIEW, REPOS_VIEW, STEPS } from "./stepTargetFixture";

describe("stepTargetCards", () => {
  it("names a PBI's change by the PBI and an agent's by its name, each with the page of the same change", () => {
    const [repos, option] = stepTargetCards(STEPS, [REPOS_VIEW, OPTION_VIEW], HREFS);

    assert.deepEqual(repos?.link, { href: "/go/pbi-repos/39657", label: "PBI-39657 Repos" });
    assert.equal(repos?.title, "PBI-39657 repos");
    assert.deepEqual(option?.link, { href: "/go/agent-config/better-refinement", label: "Better Refinement Config → Options" });
    assert.equal(option?.title, "Better Refinement · Agent tasks per PBI");
  });

  it("leaves a step without a target without a card", () => {
    const cards = stepTargetCards([{ ...STEPS[0], target: null }, STEPS[1]], [null, OPTION_VIEW], HREFS);

    assert.equal(cards[0], null);
    assert.equal(hasControlForEveryStep(cards), false);
  });

  it("has a control for every step only when none is left out", () => {
    assert.equal(hasControlForEveryStep(stepTargetCards(STEPS, [REPOS_VIEW, OPTION_VIEW], HREFS)), true);
    assert.equal(hasControlForEveryStep([]), false);
  });
});
