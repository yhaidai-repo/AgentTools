import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { AnswerForm } from "@powerloom/core/src/models/AnswerForm";
import type { HumanTaskStep } from "@powerloom/core/src/models/HumanTaskStep";
import { CloseItemForm } from "./CloseItemForm";

const noAction = async () => ({ ok: true, message: "" });
const SELECT_FORM: AnswerForm = { fields: [{ id: "which", label: "Which", kind: "select", options: ["A", "B"], required: true, default: null }] };
const FACT_FORM: AnswerForm = { fields: [{ id: "decision", label: "Decision", kind: "buttons", options: ["Add as fact", "Reject"], required: true, default: null }] };

function render(kind: string, form: AnswerForm | null = null): string {
  return renderToStaticMarkup(createElement(CloseItemForm, { action: noAction, adoId: null, itemId: "Q-1", kind, accept: "*", form }));
}

const count = (html: string, text: string) => html.split(`>${text}<`).length - 1;

describe("CloseItemForm", () => {
  it("gives a question, a finding and a question with a form one Reject and no Dismiss", () => {
    for (const html of [render("question"), render("finding"), render("question", SELECT_FORM)]) {
      assert.equal(count(html, "Reject"), 1);
      assert.doesNotMatch(html, /Dismiss/);
      assert.match(html, /value="dismiss"[^>]*name="decision"/);
    }
  });

  it("keeps a fact proposal's own Reject as its only no", () => {
    const html = render("question", FACT_FORM);

    assert.equal(count(html, "Reject"), 1);
    assert.doesNotMatch(html, /value="dismiss"|Dismiss/);
  });

  it("fills a step's answer box with what its saved control wrote", () => {
    const steps = [1, 2].map((number) => ({ action: `Step ${number}`, source: "powerloom", resource: "x", query: null, timeRange: null, reportBack: "Done" })) as unknown as HumanTaskStep[];
    const html = renderToStaticMarkup(createElement(CloseItemForm, { action: noAction, adoId: null, itemId: "HT-1", kind: "human", accept: "*", steps, stepViews: ["a", "b"], savedAnswers: { 0: "Done in PowerLoom: Saved 3 repo(s)." } }));

    assert.match(html, /name="answer:step1"[^>]*>Done in PowerLoom: Saved 3 repo\(s\)\.<\/textarea>/);
    assert.match(html, /name="answer:step2"[^>]*><\/textarea>/);
  });

  it("gives a human task Done and Cancel task, with no Reject", () => {
    const html = render("human");

    assert.equal(count(html, "Reject"), 0);
    assert.equal(count(html, "Cancel task"), 1);
  });
});
