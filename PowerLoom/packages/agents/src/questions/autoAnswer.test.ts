import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { approvalForm, approvalSteps, type AnswerForm, type FormField } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import { createdTaskOutputs } from "../taskCreation/commitCreatedTasks";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import type { TaskCommitContext } from "../taskCreation/models/TaskCommitContext";
import { answerSpecOf, approvalOfTask, assumptionText } from "./autoAnswer";
import { BASE_QUESTION_FORM } from "./baseBranchQuestion";
import { suggestedDefaultOf } from "./suggestedDefault";

const OPTIONS = ["Enable the planning workspace", "Leave it off"];

function field(id: string, overrides: Partial<FormField> = {}): FormField {
  return { id, label: id, kind: "text", options: [], required: true, default: null, ...overrides };
}

function choice(id: string, options: string[], overrides: Partial<FormField> = {}): FormField {
  return field(id, { kind: "select", options, ...overrides });
}

function formSuggestion(fields: FormField[], recommended: string | null = null, options: string[] = []) {
  return suggestedDefaultOf({ options, recommended, form: { fields } });
}

describe("the suggested default of a question without a form", () => {
  it("is the recommended option, matched ignoring case and spaces", () => {
    assert.deepEqual(suggestedDefaultOf({ options: OPTIONS, recommended: " leave it off " }), { summary: "Leave it off", values: {} });
  });

  it("is none when nothing is recommended or the recommendation is not an option", () => {
    assert.equal(suggestedDefaultOf({ options: OPTIONS, recommended: null }), null);
    assert.equal(suggestedDefaultOf({ options: OPTIONS }), null);
    assert.equal(suggestedDefaultOf({ options: OPTIONS, recommended: "Something else" }), null);
  });

  it("is taken whatever its wording says", () => {
    for (const option of ["Deploy to production", "Merge the branch", "Delete the table", "Run the data fix", "Use the credentials"]) {
      assert.equal(suggestedDefaultOf({ options: [option, "Wait"], recommended: option })?.summary, option);
    }
  });
});

describe("the suggested default of a question with a form", () => {
  it("is the field defaults when every required field has one", () => {
    const fields = [field("days", { kind: "number", default: 30 }), field("archive", { kind: "switch", default: false }), field("note", { required: false })];

    assert.deepEqual(formSuggestion(fields), { summary: "days → 30; archive → no", values: { days: 30, archive: false } });
  });

  it("lets the recommendation fill a required choice, buttons included, or replace its default", () => {
    const buttons = choice("decision", ["Keep", "Drop"], { kind: "buttons" });
    const several = choice("repos", ["Api", "Web"], { kind: "multiselect" });

    assert.deepEqual(formSuggestion([buttons], "drop")?.values, { decision: "Drop" });
    assert.deepEqual(formSuggestion([choice("cutoff", ["7", "30"], { default: "7" })], "30")?.values, { cutoff: "30" });
    assert.deepEqual(formSuggestion([several], "Web")?.values, { repos: ["Web"] });
  });

  it("is none while a required field has neither a default nor the recommendation", () => {
    assert.equal(formSuggestion([field("days", { kind: "number" })]), null);
    assert.equal(formSuggestion([choice("cutoff", ["7", "30"], { default: "7" }), field("why")], "30"), null);
    assert.equal(formSuggestion([field("why", { default: "  " })]), null);
    assert.equal(formSuggestion([choice("repos", ["Api", "Web"], { kind: "multiselect", default: [] })]), null);
    assert.equal(formSuggestion([choice("decision", ["Keep", "Drop"], { kind: "buttons" })]), null);
  });

  it("needs a required checkbox ticked", () => {
    assert.equal(formSuggestion([field("confirm", { kind: "checkbox", default: false })]), null);
    assert.deepEqual(formSuggestion([field("confirm", { kind: "checkbox", default: true })])?.values, { confirm: true });
  });

  it("doesn't guess which of two fields offering the recommendation it meant", () => {
    const fields = [choice("first", ["Yes", "No"]), choice("second", ["Yes", "No"])];

    assert.equal(formSuggestion(fields, "Yes"), null);
  });

  it("is the recommended option for a form that requires nothing and fills nothing, and none without one", () => {
    const optional = [field("note", { required: false })];

    assert.deepEqual(formSuggestion(optional, "Keep", ["Keep", "Drop"]), { summary: "Keep", values: {} });
    assert.equal(formSuggestion(optional, null, ["Keep", "Drop"]), null);
  });
});

describe("answerSpecOf", () => {
  it("gives the answer, the assumption and the resolution PowerLoom applies", () => {
    const spec = answerSpecOf("auto", { options: OPTIONS, recommended: OPTIONS[0] })!;
    const data = spec.data as { assumption: object; answer: { values: object; comment: string; by: string } };

    assert.equal(spec.resolution, assumptionText(OPTIONS[0]));
    assert.deepEqual(data.assumption, { option: OPTIONS[0], by: "auto" });
    assert.deepEqual([data.answer.values, data.answer.comment, data.answer.by], [{}, spec.resolution, "auto"]);
  });

  it("answers nothing when approval is ask", () => {
    assert.equal(answerSpecOf("ask", { options: OPTIONS, recommended: OPTIONS[0] }), null);
  });

  it("leaves a hot-fix's base-branch question for a person on Auto, even with defaults filled in", () => {
    const fields = BASE_QUESTION_FORM.fields.map((formField) => ({ ...formField, default: "release/26-7" }));

    assert.equal(answerSpecOf("auto", { options: [], form: { fields } }), null);
    assert.equal(answerSpecOf("auto", { options: [], form: BASE_QUESTION_FORM }), null);
  });

  it("leaves a question only the user decides for them on Auto, whatever it recommends or its form fills in", () => {
    const form: AnswerForm = { fields: [choice("limit", ["Largest", "Smallest"], { default: "Largest" })] };

    assert.equal(answerSpecOf("auto", { options: OPTIONS, recommended: OPTIONS[0], userDecides: true }), null);
    assert.equal(answerSpecOf("auto", { options: [], form, userDecides: true }), null);
  });

  it("reads the approval from the task's run config, ask when it has none", () => {
    assert.equal(approvalOfTask({ runConfig: { approval: "auto" } }), "auto");
    assert.equal(approvalOfTask({}), "ask");
    assert.equal(approvalOfTask(null), "ask");
  });
});

describe("what an Auto run creates", () => {
  const base = { evidence: [], dependsOn: [], options: [], steps: [], docPath: null, handoff: null, form: null, doneWhen: "", outOfScope: null, effort: "lookup", blocking: false };
  const question = { ...base, assignee: "user", kind: "question", title: "Enable the planning workspace?", goal: "Enable it?", reason: "Planning needs it", options: OPTIONS, recommended: OPTIONS[0] };
  const handoff = (gate: string) => ({ intent: "review", gate, package: { body: "The plan", refs: { results: [], items: [], notes: [] } } });
  const steps = approvalSteps('"Review the plan"');
  const review = { ...base, assignee: "user", kind: "task", title: "Review the plan", goal: "Approve it", reason: "It gates the build", steps, form: approvalForm(steps), handoff: handoff("approve") };
  const defaulted: AnswerForm = { fields: [choice("result", ["Done", "Not done"], { default: "Done" })] };
  const action = { ...review, title: "Push the branch", form: defaulted, handoff: handoff("none") };
  const agentTask = { ...base, assignee: "research", kind: "task", title: "Trace the writer", goal: "Find it", reason: "The fix depends on it" };
  const context: TaskCommitContext = { pbiId: 7, vault: "work", docsVault: "work", parentTaskId: "XT-7-001", agent: "planner", runId: 11, depth: 0 };

  const itemOf = async (approval: "auto" | "ask", task: object) => {
    const [output] = await createdTaskOutputs({} as PowerLoomDb, { ...context, approval }, [task as unknown as CreatedTask]);

    return (output.payload as { items: Record<string, any>[] }).items[0];
  };

  it("answers a question with its recommended option and records it as an assumption", async () => {
    const item = await itemOf("auto", question);

    assert.equal(item.kind, "question");
    assert.equal(item.autoAnswer.data.assumption.option, OPTIONS[0]);
    assert.equal(item.autoAnswer.data.answer.by, "auto");
    assert.equal(item.autoAnswer.resolution, assumptionText(OPTIONS[0]));
  });

  it("leaves a user-visible gap question open with its recommendation, marked as the user's to decide", async () => {
    const item = await itemOf("auto", { ...question, userDecides: true });

    assert.equal(item.autoAnswer, null);
    assert.deepEqual([item.data.userDecides, item.data.recommended], [true, OPTIONS[0]]);
  });

  it("answers a question through its form's defaults", async () => {
    const item = await itemOf("auto", { ...question, options: [], recommended: null, form: defaulted });

    assert.deepEqual(item.autoAnswer.data.answer.values, { result: "Done" });
  });

  it("approves a review that gates what follows", async () => {
    const item = await itemOf("auto", review);

    assert.equal(item.kind, "human");
    assert.deepEqual(item.autoAnswer.data.answer.values, { decision: "Approve", facts: "OK" });
  });

  it("leaves a task for an action only a person can take open, whatever its form suggests", async () => {
    assert.equal((await itemOf("auto", action)).autoAnswer, null);
  });

  it("leaves a question without a suggested default open", async () => {
    assert.equal((await itemOf("auto", { ...question, recommended: null })).autoAnswer, null);
  });

  it("runs the tasks it creates on auto", async () => {
    assert.deepEqual((await itemOf("auto", agentTask)).data.runConfig, { approval: "auto" });
  });

  it("answers, approves and passes on nothing when the run asks", async () => {
    assert.equal((await itemOf("ask", question)).autoAnswer, null);
    assert.equal((await itemOf("ask", review)).autoAnswer, null);
    assert.equal((await itemOf("ask", agentTask)).data.runConfig, undefined);
  });
});
