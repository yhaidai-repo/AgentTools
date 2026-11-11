import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ChoiceGroup } from "../models/ChoiceGroup";
import type { DialogRequest } from "../models/DialogRequest";
import { ConfirmWindow } from "./ConfirmWindow";

Object.assign(globalThis, { React });

const steps: ChoiceGroup = { name: "steps", legend: "Steps to run again", mode: "many", initial: [], min: 1, options: [{ value: "plan", label: "Planner" }, { value: "build", label: "Builder", disabled: true, title: "Only a done step can be run again." }] };
const how: ChoiceGroup = { name: "how", legend: "Each reopened step", mode: "one", initial: ["continue"], min: 1, options: [{ value: "continue", label: "Continues" }, { value: "start-over", label: "Starts over" }] };

function windowOf(groups: ChoiceGroup[] | undefined, isNotice = false): string {
  const request: DialogRequest = { options: { title: "Re-run FX-1", message: "Run again?", confirmLabel: "Re-run", groups }, isNotice, resolve: () => undefined };

  return renderToStaticMarkup(createElement(ConfirmWindow, { request, onAnswer: () => undefined }));
}

describe("the confirm window", () => {
  it("draws each question as a fieldset of chips, checkboxes for many and radios for one, a disabled chip with its reason as the tooltip", () => {
    const html = windowOf([steps, how]);

    assert.equal(html.match(/<fieldset class="confirm-choices"/g)?.length, 2);
    assert.match(html, /<legend>Steps to run again<\/legend>/);
    assert.equal(html.match(/type="checkbox"/g)?.length, 2);
    assert.equal(html.match(/type="radio"/g)?.length, 2);
    assert.match(html, /<label class="repo-check" title="Only a done step can be run again\."><input type="checkbox"[^>]*disabled=""/);
    assert.match(html, /<input type="radio" name="how" checked="" value="continue"/);
  });

  it("keeps the confirm button off until every question has its minimum", () => {
    assert.match(windowOf([steps, how]), /<button[^>]*disabled=""[^>]*>Re-run</);
    assert.doesNotMatch(windowOf([how]), /<button[^>]*disabled=""[^>]*>Re-run</);
  });

  it("is the plain question, with no fieldset, when there is nothing to choose", () => {
    const html = windowOf(undefined);

    assert.doesNotMatch(html, /fieldset/);
    assert.doesNotMatch(html, /<button[^>]*disabled=""[^>]*>Re-run</);
    assert.match(html, />Cancel</);
  });

  it("has OK only for a notice", () => {
    assert.doesNotMatch(windowOf(undefined, true), />Cancel</);
  });
});
