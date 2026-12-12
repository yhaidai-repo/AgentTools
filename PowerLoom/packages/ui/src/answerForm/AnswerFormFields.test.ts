import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AnswerForm } from "@powerloom/core/src/models/AnswerForm";
import type { FormField } from "@powerloom/core/src/models/FormField";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AnswerButtons } from "./AnswerButtons";
import { AnswerFormFields } from "./AnswerFormFields";

function field(overrides: Partial<FormField> & Pick<FormField, "id" | "kind">): FormField {
  return { label: overrides.id, options: [], required: false, default: null, ...overrides };
}

function htmlOf(...fields: FormField[]): string {
  const form: AnswerForm = { fields };

  return renderToStaticMarkup(createElement(AnswerFormFields, { form }));
}

describe("AnswerFormFields", () => {
  it("draws a select in a labelled field with its options and default", () => {
    const html = htmlOf(field({ id: "env", label: "Environment", kind: "select", options: ["dev", "prod"], default: "prod" }));

    assert.match(html, /<select name="answer:env"[^>]*>/);
    assert.match(html, /<option value="prod" selected="">prod<\/option>/);
    assert.match(html, /<option value="dev">dev<\/option>/);
  });

  it("draws a multiselect as toggle chips that post one value per option", () => {
    const html = htmlOf(field({ id: "repos", label: "Repos", kind: "multiselect", options: ["api", "web"], default: ["web"] }));

    assert.match(html, /class="repo-check"/);
    assert.match(html, /<input type="checkbox" name="answer:repos" checked="" value="web"\/>/);
    assert.match(html, /<input type="checkbox" name="answer:repos" value="api"\/>/);
  });

  it("draws a switch with the design system's switch and a checkbox as a plain check", () => {
    const html = htmlOf(field({ id: "notify", kind: "switch", default: true }), field({ id: "sure", kind: "checkbox", required: true }));

    assert.match(html, /class="switch-field"/);
    assert.match(html, /name="answer:notify"[^>]*checked=""/);
    assert.match(html, /class="check-field"/);
    assert.match(html, /<input type="checkbox" required="" name="answer:sure"\/>/);
  });

  it("draws text and number inputs, naming a required one", () => {
    const html = htmlOf(field({ id: "why", label: "Why", kind: "text", required: true }), field({ id: "count", label: "Count", kind: "number", default: 3 }));

    assert.match(html, /<textarea name="answer:why" rows="2" required=""><\/textarea>/);
    assert.match(html, /<small>required<\/small>/);
    assert.match(html, /<input type="number" step="any" name="answer:count" value="3"\/>/);
  });

  it("gives a prefilled text field the rows its whole text needs, up to a cap", () => {
    const draft = ["Thank you for the detailed report.", "", "x".repeat(150)].join("\n");
    const html = htmlOf(field({ id: "reply", kind: "text", default: draft }), field({ id: "long", kind: "text", default: "y\n".repeat(60) }));

    assert.match(html, /<textarea name="answer:reply" rows="5">/);
    assert.match(html, /<textarea name="answer:long" rows="24">/);
  });

  it("keeps the optional comment, and leaves the buttons field to the form's own button row", () => {
    const html = htmlOf(field({ id: "pick", kind: "buttons", options: ["Approve", "Reject"] }));

    assert.match(html, /<textarea name="resolution"[^>]*placeholder="Comment \(optional\)"/);
    assert.doesNotMatch(html, /Approve/);
  });
});

describe("AnswerButtons", () => {
  it("submits the form on each click with the option as the answer", () => {
    const html = renderToStaticMarkup(createElement(AnswerButtons, { field: field({ id: "pick", label: "Verdict", kind: "buttons", options: ["Approve", "Reject"] }), disabled: false, hasComment: false }));

    assert.match(html, /<button type="submit" value="Approve" class="secondary" name="answer:pick">Approve<\/button>/);
    assert.match(html, /<button type="submit" value="Reject" class="secondary" name="answer:pick">Reject<\/button>/);
    assert.match(html, /aria-label="Verdict"/);
  });

  it("fills only the question's recommended option and says so to a screen reader (KI-027)", () => {
    const html = renderToStaticMarkup(createElement(AnswerButtons, { field: field({ id: "pick", label: "Your answer", kind: "buttons", options: ["Run the test plan", "Change the test plan first"] }), disabled: false, hasComment: false, recommended: "Run the test plan" }));

    assert.match(html, /value="Run the test plan" title="Recommended" aria-label="Run the test plan \(recommended\)" name="answer:pick">Run the test plan<\/button>/);
    assert.match(html, /value="Change the test plan first" class="secondary" name="answer:pick">Change the test plan first<\/button>/);
  });
});
