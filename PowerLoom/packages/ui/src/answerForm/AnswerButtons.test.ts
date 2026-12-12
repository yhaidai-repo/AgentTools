import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FormField } from "@powerloom/core/src/models/FormField";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AnswerButtons } from "./AnswerButtons";

const PICK: FormField = { id: "pick", label: "Verdict", kind: "buttons", options: ["Approve", "Reject"], required: false, default: null };

function otherButtonOf(hasComment: boolean): string {
  const html = renderToStaticMarkup(createElement(AnswerButtons, { field: PICK, disabled: false, hasComment }));

  return html.match(/<button[^>]*>Other \(use my comment\)<\/button>/)?.[0] ?? "";
}

describe("AnswerButtons Other", () => {
  it("is disabled until the comment has text", () => {
    assert.match(otherButtonOf(false), /disabled=""/);
    assert.doesNotMatch(otherButtonOf(true), /disabled/);
  });

  it("submits the field as Other without validating the form, as an outlined button", () => {
    const button = otherButtonOf(true);

    assert.match(button, /name="answer:pick"/);
    assert.match(button, /value="Other"/);
    assert.match(button, /class="secondary other-answer"/);
    assert.match(button, /formNoValidate=""/);
  });

  it("is drawn after the options", () => {
    const html = renderToStaticMarkup(createElement(AnswerButtons, { field: PICK, disabled: false, hasComment: true }));

    assert.ok(html.indexOf("Reject") < html.indexOf("Other (use my comment)"));
  });
});
