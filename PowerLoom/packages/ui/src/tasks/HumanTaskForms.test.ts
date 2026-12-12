import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { stepTargetCards } from "../lib/stepTargetCards";
import { ACTIONS, HREFS, OPTION_VIEW, REPOS_VIEW, STEPS } from "../lib/stepTargetFixture";
import { HumanTaskForms } from "./HumanTaskForms";

Object.assign(globalThis, { React });

const closeForm = { action: async () => ({ ok: true, message: "" }), adoId: 39657, itemId: "HT-1", kind: "human", accept: "*", steps: STEPS };

describe("HumanTaskForms", () => {
  it("shows the controls above the close form, outside it", () => {
    const html = renderToStaticMarkup(createElement(HumanTaskForms, { heading: "Close the task", cards: stepTargetCards(STEPS, [REPOS_VIEW, OPTION_VIEW], HREFS), actions: ACTIONS, closeForm }));

    assert.ok(html.indexOf("Save repos") < html.indexOf("Close the task"));
    assert.ok(html.indexOf("Save option") < html.indexOf("Close the task"));
    assert.ok(html.indexOf("Close the task") < html.indexOf(">Done<"));
  });
});
