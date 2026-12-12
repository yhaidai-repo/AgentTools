import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ItemDetail } from "@powerloom/core/src/models/ItemDetail";
import type { TaskHrefs } from "../models/TaskHrefs";
import { ACTIONS, HREFS, OPTION_VIEW, REPOS_VIEW, STEPS } from "../lib/stepTargetFixture";
import { InlineItem } from "./InlineItem";
import { ItemOpenForms } from "./ItemOpenForms";

const hrefs = {} as TaskHrefs;
const noAction = async () => ({ ok: true, message: "" });

function item(kind: string, status: string, data: Record<string, unknown>): ItemDetail["item"] {
  return { id: "F-1", pbiId: null, kind, title: "T", body: "OrderArchiver skips orders.", status, assignee: "human", data } as unknown as ItemDetail["item"];
}

const forms = (row: ItemDetail["item"]) => renderToStaticMarkup(createElement(ItemOpenForms, { item: row, hrefs, close: noAction, submitFinding: noAction, accept: "*" }));

describe("ItemOpenForms", () => {
  it("gives a finding Submit to vault, then the close form", () => {
    const html = forms(item("finding", "open", { type: "issue", project: "shop" }));

    assert.match(html, /<h2>Submit to vault<\/h2>[\s\S]*<h2>Or close it here<\/h2>[\s\S]*Reject/);
    assert.ok(html.indexOf("Submit to vault") < html.indexOf("Or close it here"));
  });

  it("says a finding that is being added is, and shows no form", () => {
    const html = forms(item("finding", "in-progress", { type: "issue", project: "shop" }));

    assert.match(html, /Being added to the register/);
    assert.doesNotMatch(html, /<form|Reject/);
  });

  it("gives a question its answer form", () => {
    const html = forms(item("question", "open", { why: "x", options: ["A", "B"] }));

    assert.match(html, /<h2>Your answer<\/h2>/);
    assert.doesNotMatch(html, /Submit to vault/);
  });
});

describe("ItemOpenForms for a person's task that changes PowerLoom", () => {
  const task = item("human", "open", { why: "Cap reached", solves: "More tasks", steps: STEPS });
  const targeted = (row: ItemDetail["item"]) => renderToStaticMarkup(createElement(ItemOpenForms, { item: row, hrefs: HREFS, close: noAction, submitFinding: noAction, accept: "*", stepTargets: [REPOS_VIEW, OPTION_VIEW], stepTargetActions: ACTIONS }));

  it("shows the controls above the close form, and each change only once", () => {
    const html = targeted(task);

    assert.ok(html.indexOf("Save repos") < html.indexOf("Close the task"));
    assert.ok(html.indexOf("Save option") < html.indexOf("Close the task"));
    assert.ok(html.indexOf("Close the task") < html.indexOf(">Done<"));
    assert.doesNotMatch(html, /Changes:/);
  });

  it("shows a task whose steps have no controls here as before, with what each step changes", () => {
    const html = renderToStaticMarkup(createElement(ItemOpenForms, { item: task, hrefs: HREFS, close: noAction, submitFinding: noAction, accept: "*" }));

    assert.doesNotMatch(html, /Save repos|Change it here/);
    assert.match(html, /Changes:<\/strong> .*repos: add MobileApi/);
  });

  it("leaves a task without targets as it was", () => {
    const html = forms(item("human", "open", { why: "x", solves: "y", steps: [{ ...STEPS[0], target: null, source: "portal" }] }));

    assert.doesNotMatch(html, /Change it here/);
  });
});

describe("InlineItem", () => {
  it("shows a finding's row the same forms as its page, and no empty Options heading", () => {
    const row = item("finding", "open", { type: "issue", project: "shop", default: [], options: [] });
    const html = renderToStaticMarkup(createElement(InlineItem, { item: row, hrefs, close: noAction, submitFinding: noAction, accept: "*" }));

    assert.ok(html.includes(forms(row).replace(/<script>[\s\S]*$/, "")));
    assert.doesNotMatch(html, /Options|None\./);
  });
});

describe("ItemOpenForms of a fact proposal", () => {
  const options = ["Add as open question", "Add as fact", "Add as known issue", "Reject"];
  const formOf = (buttons: string[]) => ({ fields: [{ id: "decision", label: "Where should this go?", kind: "buttons", options: buttons, required: true, default: null }] });
  const proposal = (data: Record<string, unknown>) => item("question", "open", { fact: { project: "shop", claim: "x" }, form: formOf(data.options as string[]), ...data });

  it("shows a new proposal's registers with the suggested one first, one Reject and no Dismiss", () => {
    const html = forms(proposal({ options, recommended: "Add as open question", kind: "open-question" }));

    assert.ok(html.indexOf(">Add as open question<") < html.indexOf(">Add as fact<"));
    assert.equal(html.split(">Reject<").length - 1, 1);
    assert.match(html, /Suggested/);
    assert.doesNotMatch(html, /Dismiss|value="dismiss"/);
  });

  it("shows an old proposal's Accept and Reject", () => {
    const html = forms(proposal({ options: ["Accept", "Reject"] }));

    assert.match(html, />Accept</);
    assert.equal(html.split(">Reject<").length - 1, 1);
  });
});
