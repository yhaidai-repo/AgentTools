import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateForm } from "../answerForms/validateForm";
import { approvalForm, approvalSteps } from "./approvalSteps";
import { confirmsFacts, decisionOf, isApproval, reviewAnswers, statesNothingToChange } from "./reviewAnswers";

const RESOLUTION = "### 1. Review the plan and decide\n\nchanges: archive after 30 days\n\n### 2. Check the facts and assumptions it rests on\n\nThe limit is 30, not 7.\n\n### Note\n\nthanks";
const FORM_RESOLUTION = "### 1. Review the plan and decide\n\nRequest changes\n\n### 2. Check the facts and assumptions it rests on\n\nCorrect\n\n### 3. What to change (for Request changes)\n\nrename the job\n\n### 4. What to correct (for Correct)\n\nthe host is the scheduler\n\n### Note\n\nthanks";

describe("reviewAnswers", () => {
  it("reads the decision and the facts answer of a review", () => {
    assert.deepEqual(reviewAnswers(RESOLUTION), { decision: "changes: archive after 30 days", facts: "The limit is 30, not 7.", changes: "", corrections: "", note: "thanks" });
  });

  it("reads the form's boxes and its note", () => {
    assert.deepEqual(reviewAnswers(FORM_RESOLUTION), { decision: "Request changes", facts: "Correct", changes: "rename the job", corrections: "the host is the scheduler", note: "thanks" });
  });

  it("gives empty answers for a review closed without them", () => {
    assert.deepEqual(reviewAnswers(null), { decision: "", facts: "", changes: "", corrections: "", note: "" });
    assert.deepEqual(reviewAnswers("### 2. Check\n\nok"), { decision: "", facts: "ok", changes: "", corrections: "", note: "" });
  });

  it("counts plain approval words as approve, never with conditions (KI-019)", () => {
    for (const word of ["`approve`", "Approved.", "Approve", "ok", "OK.", "okay", "yes", "LGTM"]) {
      assert.equal(isApproval(word), true, word);
    }

    for (const text of ["approve, but rename the job", "changes: ok", "Request changes", "not ok"]) {
      assert.equal(isApproval(text), false, text);
    }
  });

  it("reads a decision as changes only when it isn't an approval word", () => {
    assert.equal(decisionOf("ok"), "approve");
    assert.equal(decisionOf("changes: archive after 30 days"), "changes");
    assert.equal(decisionOf("Request changes"), "changes");
  });

  it("takes ok or nothing as confirmed facts and anything else as corrections", () => {
    assert.equal(confirmsFacts("`ok`"), true);
    assert.equal(confirmsFacts(""), true);
    assert.equal(confirmsFacts("OK"), true);
    assert.equal(confirmsFacts("Correct"), false);
    assert.equal(confirmsFacts("The limit is 30"), false);
  });

  it("sees a text that says nothing to change: empty, an approval word, only 'correct' or 'changes: ok'", () => {
    for (const text of ["", "ok", "changes: ok", "changes:", "Correct", "yes"]) {
      assert.equal(statesNothingToChange(text), true, text);
    }

    assert.equal(statesNothingToChange("changes: archive after 30 days"), false);
  });
});

describe("approvalForm (KI-018)", () => {
  const steps = approvalSteps('"Review the plan"');

  it("is a valid answer form whose first field is the required decision the gate reads", () => {
    const form = validateForm(approvalForm(steps));

    assert.equal(form.ok, true);
    assert.deepEqual(approvalForm(steps).fields.slice(0, 2).map((field) => [field.label, field.options, field.required]), [
      ['Review "Review the plan" and decide', ["Approve", "Request changes"], true],
      ["Check the facts and assumptions it rests on", ["OK", "Correct"], false],
    ]);
  });

  it("defaults the facts check to OK and keeps a box for the changes and one for the corrections", () => {
    const fields = approvalForm(steps).fields;

    assert.equal(fields[1].default, "OK");
    assert.deepEqual(fields.slice(2).map((field) => [field.kind, field.required]), [["text", false], ["text", false]]);
  });

  it("no longer asks for typed words in the steps", () => {
    assert.deepEqual(steps.map((step) => step.reportBack), ["Choose Approve or Request changes in the form", "Choose OK or Correct in the form"]);
  });
});
