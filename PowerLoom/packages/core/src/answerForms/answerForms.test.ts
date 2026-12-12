import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { answerLines, displayValue, formLines } from "./answerLines";
import { questionFormOf } from "./decisionForm";
import { answerOf, formOf } from "./formOf";
import { answerTextOf, answersViewOf, formTextOf } from "./itemForms";
import { normalizeValue } from "./normalizeValue";
import { validateForm } from "./validateForm";

const DECISION = { id: "decision", label: "Approve the plan?", kind: "buttons", options: ["approve", "changes"] };

const FORM = {
  fields: [
    DECISION,
    { id: "env", label: "Environment", kind: "select", options: ["dev", "stage", "prod"], required: true, default: "stage" },
    { id: "teams", label: "Teams", kind: "multiselect", options: ["a", "b", "c"], default: ["a", "c"] },
    { id: "notify", label: "Notify", kind: "switch", default: true },
    { id: "sure", label: "I checked", kind: "checkbox", required: true },
    { id: "why", label: "Why", kind: "text" },
    { id: "days", label: "Days", kind: "number", default: 30 },
  ],
};

function problemOf(...fields: unknown[]): string {
  const checked = validateForm({ fields });

  assert.equal(checked.ok, false);

  return checked.ok ? "" : checked.error;
}

describe("validateForm", () => {
  it("reads a form of every kind and always requires the buttons field", () => {
    const form = validateForm(FORM);

    assert.equal(form.ok, true);
    assert.deepEqual(form.ok && form.value.fields.map((field) => [field.id, field.kind, field.required]), [
      ["decision", "buttons", true], ["env", "select", true], ["teams", "multiselect", false], ["notify", "switch", false], ["sure", "checkbox", true], ["why", "text", false], ["days", "number", false],
    ]);
    assert.deepEqual(form.ok && form.value.fields[2].default, ["a", "c"]);
  });

  it("refuses a field that breaks a rule, naming the field and the rule", () => {
    assert.match(problemOf({ id: "x", label: "X", kind: "slider" }), /^Form field 1 has the kind `slider`/);
    assert.match(problemOf({ id: "1x", label: "X", kind: "text" }), /needs an `id`/);
    assert.match(problemOf({ id: "x", label: "", kind: "text" }), /needs a `label`/);
    assert.match(problemOf({ id: "x", label: "X", kind: "select", options: ["only"] }), /give 2 to 20 `options`/);
    assert.match(problemOf({ id: "x", label: "X", kind: "buttons", options: ["a", "b", "c", "d", "e", "f", "g"] }), /give 2 to 6 `options`/);
    assert.match(problemOf({ id: "x", label: "X", kind: "select", options: ["a", "a"] }), /repeated/);
    assert.match(problemOf({ id: "x", label: "X", kind: "text", options: ["a", "b"] }), /takes no `options`/);
    assert.match(problemOf({ id: "x", label: "X", kind: "select", options: ["a", "b"], default: "c" }), /`default` that does not fit/);
    assert.match(problemOf({ id: "x", label: "X", kind: "switch", default: "yes" }), /`default` that does not fit/);
    assert.match(problemOf({ id: "x", label: "X", kind: "buttons", options: ["a", "b"], default: "a" }), /no `default`/);
    assert.match(problemOf({ id: "x", label: "X", kind: "text", required: "yes" }), /`required`/);
  });

  it("refuses what spans fields: none or too many, repeated ids, two buttons fields, and anything that is not a form", () => {
    assert.match(problemOf(), /1 to 20 fields/);
    assert.match(problemOf(...Array.from({ length: 21 }, (_, index) => ({ id: `f${index}`, label: "F", kind: "text" }))), /1 to 20 fields/);
    assert.match(problemOf({ id: "a", label: "A", kind: "text" }, { id: "a", label: "B", kind: "text" }), /different/);
    assert.match(problemOf(DECISION, { id: "b", label: "B", kind: "buttons", options: ["x", "y"] }), /at most one buttons field/);
    assert.equal(validateForm(["a"]).ok, false);
    assert.equal(validateForm(null).ok, false);
  });
});

describe("normalizeValue", () => {
  const form = validateForm(FORM);
  const field = (id: string) => (form.ok ? form.value.fields.find((entry) => entry.id === id)! : (undefined as never));

  it("returns each kind in the shape it is stored in", () => {
    assert.deepEqual(normalizeValue(field("decision"), "approve"), { ok: true, value: "approve" });
    assert.deepEqual(normalizeValue(field("teams"), ["c", "a"]), { ok: true, value: ["a", "c"] });
    assert.deepEqual(normalizeValue(field("notify"), false), { ok: true, value: false });
    assert.deepEqual(normalizeValue(field("days"), 2.5), { ok: true, value: 2.5 });
    assert.deepEqual(normalizeValue(field("why"), "  text  "), { ok: true, value: "text" });
  });

  it("refuses a value that does not fit", () => {
    assert.deepEqual(normalizeValue(field("decision"), "maybe"), { ok: false, error: '"Approve the plan?" has no option "maybe"; use approve / changes.' });
    assert.equal(normalizeValue(field("teams"), "a").ok, false);
    assert.equal(normalizeValue(field("notify"), "yes").ok, false);
    assert.equal(normalizeValue(field("days"), "ten").ok, false);
    assert.equal(normalizeValue(field("why"), 5).ok, false);
  });
});

describe("formOf and answerOf", () => {
  it("reads the stored form, and a human task's steps as one text field each", () => {
    const steps = { why: "w", solves: "s", steps: [{ action: "Run the query" }, { action: "" }] };

    assert.deepEqual(formOf({ form: FORM })?.fields.map((field) => field.id), ["decision", "env", "teams", "notify", "sure", "why", "days"]);
    assert.deepEqual(formOf(steps)?.fields.map((field) => [field.id, field.label, field.kind]), [["step1", "Run the query", "text"], ["step2", "Step 2", "text"]]);
    assert.equal(formOf({ ...steps, form: FORM })?.fields[0].id, "decision");
    assert.equal(formOf({ why: "w" }), null);
    assert.equal(formOf(null), null);
    assert.equal(formOf({ form: { fields: [] } }), null);
  });

  it("reads the stored answer with who and when", () => {
    const data = { form: FORM, answer: { values: { decision: "approve" }, comment: "Ship it", by: "human", at: "2026-11-12T09:00:00Z" } };

    assert.deepEqual(answerOf(data), { values: { decision: "approve" }, comment: "Ship it", by: "human", at: "2026-11-12T09:00:00Z" });
    assert.equal(answerOf({ form: FORM }), null);
  });
});

describe("what the next run reads", () => {
  const data = {
    form: FORM,
    answer: { values: { decision: "changes", env: "stage", teams: ["a", "b"], notify: true, days: 2.5, why: "line one\nline two" }, comment: "See above", by: "human", at: "2026-11-12T09:00:00Z" },
  };

  it("shows label → value lines, a long value continued under its label, then the comment", () => {
    assert.equal(answerTextOf(data), [
      "- Approve the plan? → changes",
      "- Environment → stage",
      "- Teams → a, b",
      "- Notify → yes",
      "- Why → line one\n  line two",
      "- Days → 2.5",
      "- Comment → See above",
    ].join("\n"));
  });

  it("shows the answers as {label: value} with who and when for ref_read", () => {
    assert.deepEqual(answersViewOf(data), {
      answers: { "Approve the plan?": "changes", Environment: "stage", Teams: "a, b", Notify: "yes", Why: "line one\nline two", Days: "2.5" },
      comment: "See above",
      by: "human",
      at: "2026-11-12T09:00:00Z",
    });
    assert.equal(answersViewOf({ form: FORM }), null);
    assert.equal(answerTextOf({ why: "w" }), null);
  });

  it("says a buttons field was answered Other with the person's own words in the comment, once", () => {
    const other = { form: FORM, answer: { values: { decision: "Other" }, comment: "Neither: split it", by: "human", at: "2026-11-12T09:00:00Z" } };

    assert.equal(answerTextOf(other), ["- Approve the plan? → Other (own answer, in the comment)", "- Comment → Neither: split it"].join("\n"));
    assert.equal(answersViewOf(other)?.answers["Approve the plan?"], "Other (own answer, in the comment)");
  });

  it("lists the fields of a form still to be answered", () => {
    assert.equal(formTextOf({ form: FORM })?.split("\n")[0], "- Approve the plan? (buttons: approve / changes), required");
    assert.equal(formTextOf({ form: FORM })?.split("\n")[3], "- Notify (switch)");
    assert.equal(formTextOf({ why: "w" }), null);
    assert.deepEqual(formLines({ fields: [] }), []);
    assert.deepEqual(answerLines({ fields: [] }, { values: {}, comment: null, by: "", at: "" }), []);
    assert.equal(displayValue({ id: "n", label: "N", kind: "number", options: [], required: false, default: null }, 3), "3");
  });
});

describe("labels", () => {
  it("refuses two fields with one label, and tells apart two steps that share one", () => {
    assert.match(problemOf({ id: "a", label: "Env", kind: "text" }, { id: "b", label: "env", kind: "text" }), /labels of a form's fields must be different/);
    assert.deepEqual(formOf({ steps: [{ action: "Run it" }, { action: "run it" }, { action: "Run it" }] })?.fields.map((field) => field.label), ["Run it", "run it (2)", "Run it (3)"]);

    const long = "x".repeat(130);
    const labels = formOf({ steps: [{ action: long }, { action: long }] })?.fields.map((field) => field.label) ?? [];

    assert.equal(new Set(labels).size, 2);
    assert.ok(labels.every((label) => label.length <= 120));
  });

  it("keeps the answers of two steps apart in the view ref_read shows", () => {
    const data = { steps: [{ action: "Run it" }, { action: "Run it" }], answer: { values: { step1: "a", step2: "b" }, comment: null, by: "human", at: "t" } };

    assert.deepEqual(answersViewOf(data)?.answers, { "Run it": "a", "Run it (2)": "b" });
  });
});

describe("questionFormOf", () => {
  it("offers up to six options as buttons, and keeps a form the agent gave", () => {
    const own = { fields: [{ id: "x", label: "X", kind: "switch" as const, options: [], required: false, default: null }] };
    const form = questionFormOf(null, ["Run the test plan", "Change the test plan first"]);

    assert.deepEqual(form?.fields.map((field) => [field.kind, field.label, field.required]), [["buttons", "Your answer", true]]);
    assert.equal(validateForm(form).ok, true);
    assert.equal(questionFormOf(own, ["A", "B"]), own);
  });

  it("offers more options as a select, up to the select's limit", () => {
    const seven = questionFormOf(null, ["1", "2", "3", "4", "5", "6", "7"]);
    const tooMany = questionFormOf(null, Array.from({ length: 21 }, (_, index) => `option ${index}`));

    assert.deepEqual(seven?.fields.map((field) => [field.kind, field.default]), [["select", null]]);
    assert.equal(validateForm(seven).ok, true);
    assert.equal(tooMany, null);
  });

  it("drops empty, over-long and repeated options, and makes no form when fewer than two remain", () => {
    const form = questionFormOf(null, [" A ", "A", "", "x".repeat(101), "x".repeat(100)]);

    assert.deepEqual(form?.fields[0].options, ["A", "x".repeat(100)]);
    assert.equal(validateForm(form).ok, true);
    assert.equal(questionFormOf(null, ["A", " A"]), null);
    assert.equal(questionFormOf(null, []), null);
  });
});
