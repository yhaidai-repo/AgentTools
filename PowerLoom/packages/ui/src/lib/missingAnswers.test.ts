import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AnswerForm } from "@powerloom/core/src/models/AnswerForm";
import type { FormField } from "@powerloom/core/src/models/FormField";
import { missingAnswers } from "./missingAnswers";

function field(id: string, kind: FormField["kind"], required: boolean): FormField {
  return { id, label: id, kind, options: ["a", "b"], required, default: null };
}

function dataOf(entries: [string, string][]): FormData {
  const data = new FormData();

  entries.forEach(([name, value]) => data.append(name, value));

  return data;
}

describe("missingAnswers", () => {
  const form: AnswerForm = { fields: [field("sure", "checkbox", true), field("pick", "multiselect", true), field("why", "text", true), field("env", "select", true), field("n", "number", true), field("on", "switch", true), field("opt", "text", false)] };

  it("names every required field the form leaves empty", () => {
    assert.deepEqual(Object.keys(missingAnswers(form, dataOf([]))).sort(), ["env", "n", "pick", "sure", "why"]);
  });

  it("accepts a ticked checkbox, a chosen option and a filled text, and never asks for a switch", () => {
    const data = dataOf([["answer:sure", "on"], ["answer:pick", "a"], ["answer:why", " x "], ["answer:env", "a"], ["answer:n", "3"]]);

    assert.deepEqual(missingAnswers(form, data), {});
  });

  it("lets Other with a comment pass a form whose fields are all required, and not without one", () => {
    const withButtons: AnswerForm = { fields: [...form.fields, field("pick", "buttons", true)] };

    assert.deepEqual(missingAnswers(withButtons, dataOf([["answer:pick", "Other"], ["resolution", "My own answer"]])), {});
    assert.ok("why" in missingAnswers(withButtons, dataOf([["answer:pick", "Other"], ["resolution", "  "]])));
  });

  it("treats blank text as empty", () => {
    assert.ok("why" in missingAnswers(form, dataOf([["answer:why", "   "]])));
  });
});
