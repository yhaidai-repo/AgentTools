import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { localItem } from "@powerloom/db";
import { answersForDecision, answersFromForm } from "./humanTaskAnswers";

type Item = typeof localItem.$inferSelect;

const FORM = {
  fields: [
    { id: "decision", label: "Approve?", kind: "buttons", options: ["approve", "changes"] },
    { id: "env", label: "Environment", kind: "select", options: ["dev", "stage"] },
    { id: "teams", label: "Teams", kind: "multiselect", options: ["a", "b"] },
    { id: "notify", label: "Notify", kind: "switch" },
    { id: "sure", label: "Sure", kind: "checkbox" },
    { id: "days", label: "Days", kind: "number" },
    { id: "why", label: "Why", kind: "text" },
  ],
};

function formData(entries: [string, string][]): FormData {
  const form = new FormData();

  entries.forEach(([name, value]) => form.append(name, value));

  return form;
}

describe("answersFromForm", () => {
  it("reads each kind from the page's fields: a click, a choice, several choices, a flag by being there, a number and a text", () => {
    const item = { data: { form: FORM } } as Item;
    const form = formData([["answer:decision", "changes"], ["answer:env", "dev"], ["answer:teams", "a"], ["answer:teams", "b"], ["answer:notify", "on"], ["answer:days", "2.5"], ["answer:why", "  because  "]]);

    assert.deepEqual(answersFromForm(item, form), { decision: "changes", env: "dev", teams: ["a", "b"], notify: true, sure: false, days: 2.5, why: "because" });
  });

  it("leaves out what the person left empty, and sends a number that is not one as typed so the API names the field", () => {
    const item = { data: { form: FORM } } as Item;

    assert.deepEqual(answersFromForm(item, formData([["answer:days", "ten"], ["answer:why", "  "]])), { notify: false, sure: false, days: "ten" });
  });

  it("reads the per-step text answers of a human task from before forms, and none for an item without a form", () => {
    const steps = { data: { steps: [{ action: "Run it" }, { action: "Check it" }] } } as Item;

    assert.deepEqual(answersFromForm(steps, formData([["answer:step1", "done"]])), { step1: "done" });
    assert.deepEqual(answersFromForm({ data: { why: "w" } } as Item, formData([["answer:x", "y"]])), {});
  });
});

describe("answersForDecision", () => {
  const item = { data: { form: FORM } } as Item;
  const form = formData([["answer:notify", "on"], ["answer:why", "typed"]]);

  it("sends the answers with an answer or done", () => {
    assert.deepEqual(answersForDecision(item, form, "answer"), { notify: true, sure: false, why: "typed" });
    assert.deepEqual(answersForDecision(item, form, "done"), { notify: true, sure: false, why: "typed" });
  });

  it("sends none with a dismissal or a cancellation, so the switches a form always fills in never block it", () => {
    assert.deepEqual(answersForDecision(item, form, "dismiss"), {});
    assert.deepEqual(answersForDecision(item, form, "cancel"), {});
    assert.deepEqual(answersForDecision({ data: { steps: [{ action: "Run it" }] } } as Item, formData([["answer:step1", "half"]]), "cancel"), {});
  });
});
