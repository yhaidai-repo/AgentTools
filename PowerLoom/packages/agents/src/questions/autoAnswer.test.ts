import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { createdTaskOutputs } from "../taskCreation/commitCreatedTasks";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import type { TaskCommitContext } from "../taskCreation/models/TaskCommitContext";
import { answerSpecOf, approvalOfTask, autoChoiceOf, assumptionText } from "./autoAnswer";

const OPTIONS = ["Enable the planning workspace", "Leave it off"];

describe("autoChoiceOf (KI-011)", () => {
  it("takes the recommended option on Auto", () => {
    assert.equal(autoChoiceOf("auto", { options: OPTIONS, recommended: "Enable the planning workspace", safeToAssume: true }), "Enable the planning workspace");
  });

  it("matches the recommendation to an option ignoring case and spaces", () => {
    assert.equal(autoChoiceOf("auto", { options: OPTIONS, recommended: " leave it off ", safeToAssume: true }), "Leave it off");
  });

  it("waits for a person when approval is ask, nothing is recommended, the recommendation is not an option, or a form answers it", () => {
    assert.equal(autoChoiceOf("ask", { options: OPTIONS, recommended: OPTIONS[0] }), null);
    assert.equal(autoChoiceOf("auto", { options: OPTIONS, recommended: null }), null);
    assert.equal(autoChoiceOf("auto", { options: OPTIONS }), null);
    assert.equal(autoChoiceOf("auto", { options: OPTIONS, recommended: "Something else" }), null);
    assert.equal(autoChoiceOf("auto", { options: OPTIONS, recommended: OPTIONS[0], form: { fields: [] } }), null);
  });

  it("reads the approval from the task's run config, ask when it has none", () => {
    assert.equal(approvalOfTask({ runConfig: { approval: "auto" } }), "auto");
    assert.equal(approvalOfTask({}), "ask");
    assert.equal(approvalOfTask(null), "ask");
  });
});

describe("a question created on an Auto flow", () => {
  const question = { assignee: "user", kind: "question", title: "Enable the planning workspace for DT-1-002?", goal: "Enable it?", reason: "Planning needs it", options: OPTIONS, recommended: OPTIONS[0], safeToAssume: true, evidence: [], dependsOn: [], steps: [], docPath: null, handoff: null, form: null, doneWhen: "", outOfScope: null, effort: "lookup", blocking: false } as unknown as CreatedTask;
  const context: TaskCommitContext = { pbiId: 7, vault: "work", docsVault: "work", parentTaskId: "XT-7-001", agent: "planner", runId: 11, depth: 0 };

  const itemOf = async (approval: "auto" | "ask", task: object) => {
    const [output] = await createdTaskOutputs({} as PowerLoomDb, { ...context, approval }, [task as CreatedTask]);

    return (output.payload as { items: { kind: string; autoAnswer: { resolution: string; data: { assumption: { option: string }; answer: { by: string } } } | null }[] }).items[0];
  };

  it("is answered with the recommended option and recorded as an assumption", async () => {
    const item = await itemOf("auto", question);

    assert.equal(item.kind, "question");
    assert.equal(item.autoAnswer?.data.assumption.option, OPTIONS[0]);
    assert.equal(item.autoAnswer?.data.answer.by, "auto");
    assert.equal(item.autoAnswer?.resolution, assumptionText(OPTIONS[0]));
  });

  it("stays open for a person when the flow asks, or when the question has no recommendation", async () => {
    assert.equal((await itemOf("ask", question)).autoAnswer, null);
    assert.equal((await itemOf("auto", { ...question, recommended: null })).autoAnswer, null);
  });
});

describe("answerSpecOf", () => {
  it("gives the answer, the assumption and the resolution PowerLoom applies with the answered status", () => {
    const spec = answerSpecOf("auto", { options: OPTIONS, recommended: OPTIONS[0], safeToAssume: true })!;

    assert.equal(spec.resolution, assumptionText(OPTIONS[0]));
    assert.deepEqual((spec.data as { assumption: object }).assumption, { option: OPTIONS[0], by: "auto" });
    assert.equal(answerSpecOf("ask", { options: OPTIONS, recommended: OPTIONS[0], safeToAssume: true }), null);
  });
});

describe("the risk screen on Auto (KI-011)", () => {
  it("never takes a recommendation the agent didn't mark safe", () => {
    assert.equal(autoChoiceOf("auto", { options: OPTIONS, recommended: OPTIONS[0] }), null);
    assert.equal(autoChoiceOf("auto", { options: OPTIONS, recommended: OPTIONS[0], safeToAssume: false }), null);
  });

  it("never takes a risky option, even when marked safe", () => {
    for (const risky of ["Deploy to production", "Merge the branch", "Delete the table", "Drop the column", "Push to main", "Run the data fix", "Use the credentials", "Release it", "Truncate the log"]) {
      assert.equal(autoChoiceOf("auto", { options: [risky, "Wait"], recommended: risky, safeToAssume: true }), null, risky);
    }
  });

  it("never takes any option of a risky question, even when marked safe", () => {
    const question = { options: OPTIONS, recommended: OPTIONS[0], safeToAssume: true };

    assert.equal(autoChoiceOf("auto", { ...question, text: "Migrate the orders table before planning?" }), null);
    assert.equal(autoChoiceOf("auto", { ...question, text: "Run against production first?" }), null);
    assert.equal(autoChoiceOf("auto", { ...question, text: "Enable the planning workspace?" }), OPTIONS[0]);
  });
});
