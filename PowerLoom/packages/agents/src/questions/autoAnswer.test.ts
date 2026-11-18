import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { localItem, statusHistory, type PowerLoomDb } from "@powerloom/db";
import { commitCreatedTasks } from "../taskCreation/commitCreatedTasks";
import { fakeFlowDb } from "../taskCreation/fakeFlowDb";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import type { TaskCommitContext } from "../taskCreation/models/TaskCommitContext";
import { approvalOfTask, autoChoiceOf, assumptionText, takeRecommended } from "./autoAnswer";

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

  it("is answered with the recommended option and recorded as an assumption", async () => {
    const { db, saved, updated } = fakeFlowDb({ definition: { nodes: [], edges: [] } });

    await commitCreatedTasks(db, { ...context, approval: "auto" }, [question]);

    assert.equal(saved[0].kind, "question");

    const written = updated.map((entry) => entry as unknown as { data?: { assumption?: { option: string }; answer?: { by: string } }; resolution?: string; status?: string });
    const assumption = written.find((entry) => entry.data?.assumption);

    assert.equal(assumption?.data?.assumption?.option, OPTIONS[0]);
    assert.equal(assumption?.data?.answer?.by, "auto");
    assert.equal(assumption?.resolution, assumptionText(OPTIONS[0]));
    assert.equal(written.some((entry) => entry.status === "answered"), true);
  });

  it("stays open for a person when the flow asks, or when the question has no recommendation", async () => {
    const asked = fakeFlowDb({ definition: { nodes: [], edges: [] } });
    const unrecommended = fakeFlowDb({ definition: { nodes: [], edges: [] } });

    await commitCreatedTasks(asked.db, { ...context, approval: "ask" }, [question]);
    await commitCreatedTasks(unrecommended.db, { ...context, approval: "auto" }, [{ ...question, recommended: null }]);

    assert.equal(asked.updated.length, 0);
    assert.equal(unrecommended.updated.length, 0);
  });
});

describe("takeRecommended", () => {
  it("writes the answer, the resolution and the answered status in the item's history", async () => {
    const writes: { table: unknown; value: Record<string, unknown> }[] = [];
    const db = {
      select: () => ({ from: () => ({ where: async () => [{ data: { why: "Planning needs it" } }] }) }),
      update: (table: unknown) => ({ set: (value: Record<string, unknown>) => ({ where: async () => { writes.push({ table, value }); } }) }),
      insert: (table: unknown) => ({ values: async (value: Record<string, unknown>) => { writes.push({ table, value }); } }),
      transaction: async (work: (tx: unknown) => Promise<void>) => work(db),
    } as unknown as PowerLoomDb;

    await takeRecommended(db, "Q-7-001", OPTIONS[0], 11);

    const item = writes.filter((write) => write.table === localItem).map((write) => write.value);

    assert.equal(item[0].resolution, assumptionText(OPTIONS[0]));
    assert.deepEqual((item[0].data as { why: string }).why, "Planning needs it");
    assert.equal(item[1].status, "answered");
    assert.deepEqual(writes.filter((write) => write.table === statusHistory).map((write) => [write.value.toStatus, write.value.actor]), [["answered", "auto"]]);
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
