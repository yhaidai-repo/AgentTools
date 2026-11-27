import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import type { UserAction } from "@powerloom/core";
import { runToolsetOf } from "../../toolset/catalog/everyTool";
import { fakeRunPowerLoom } from "../testing/fakeRunPowerLoom";
import { actionOf, agentOf, granting, loadingDeps, neverStarting, storing } from "../testing/grantedUserAction";
import type { Ran } from "../testing/models/Ran";
import { scriptedApprovals } from "../testing/scriptedApprovals";
import type { ApprovalRow } from "../testing/models/ApprovalRow";
import { ChatActionApprover } from "./ChatActionApprover";
import { inputHashOf } from "./inputHash";

const TOOL = "custom_user-echo";
const MARK = { action: "user-echo", vault: "demo", buildKey: "build", inputHash: inputHashOf({ id: 7 }), requester: "agent:planning", taskId: "T-7-001", input: { id: 7 } };
const NEEDS_YES = { needsPersonYes: true, effect: "write" as const, writes: ["pbi.create"], hosts: ["api.example.com"] };

function question(status: string, choice: string | null = null, more: Partial<ApprovalRow> = {}): ApprovalRow {
  return { questionId: "Q-7-900", status, answeredBy: choice === null ? null : "human", choice, isUsed: false, mark: MARK, ...more };
}

// A run of an agent granted an action that needs a person's yes, whose approval questions are `rows`.
async function askingRun(test: TestContext, rows: () => ApprovalRow[] = () => [], { openIds = [] as string[], offered = null as UserAction | null } = {}) {
  const powerloom = fakeRunPowerLoom(test);
  const ran: Ran[] = [];
  const action = offered ?? actionOf("demo", NEEDS_YES, ran);
  const agent = granting(agentOf("planning"), "demo", action);
  const toolset = await runToolsetOf(agent, "planning", { writers: [] }, loadingDeps([action], { ...storing(() => agent), db: scriptedApprovals(rows, openIds) }));
  const tool = toolset.tools("first message").find((candidate) => candidate.name === TOOL)!;
  const firstMessageBlocks = async () => (await toolset.contextBlocks()).join("\n");

  return { powerloom, ran, toolset, call: (id = 7) => tool.handler({ id }), firstMessageBlocks };
}

describe("a run's call of an action that needs a person's yes", () => {
  it("asks an Approve or Reject question on the run's task, which the task waits for", async (test) => {
    const run = await askingRun(test);

    const result = await run.call();

    const [sent] = run.powerloom.sent;
    const [item] = run.powerloom.items;

    assert.equal(result.isError, true);
    assert.match(result.text, /needs a person's yes\. PowerLoom asks in Q-7-001 \(Approve or Reject\) and your task waits/);
    assert.deepEqual([sent!.path, sent!.body.rootRunId], ["/api/runs/1/outputs", 1]);
    assert.deepEqual([item!.kind, item!.pbiId, item!.parentId, item!.status, item!.assignee, item!.autoAnswer], ["question", 7, "T-7-001", "open", "human", null]);
    assert.deepEqual(item!.data.actionApproval, MARK);
    assert.deepEqual(item!.data.form.fields.map((field: any) => [field.kind, field.options, field.default]), [["buttons", ["Approve", "Reject"], null]]);
    assert.equal(item!.handoff.intent, "ask");
    assert.match(item!.handoff.body, /Hosts: api\.example\.com[\s\S]*"id": 7/);
    assert.deepEqual(run.toolset.actionApprovalWaits(), ["Q-7-001"]);
    assert.deepEqual(run.ran, []);
  });

  it("asks once while the question is open, and the task waits for it", async (test) => {
    const run = await askingRun(test, () => [question("open")]);

    const result = await run.call();

    assert.match(result.text, /PowerLoom asks in Q-7-900/);
    assert.deepEqual([run.powerloom.sent, run.toolset.actionApprovalWaits(), run.ran], [[], ["Q-7-900"], []]);
  });

  it("runs once after Approve, and asks again for the next call", async (test) => {
    let used = new Set<string>();
    const run = await askingRun(test, () => [question("answered", "Approve", { isUsed: used.has("action-approval-use:Q-7-900") })]);

    used = run.powerloom.used;

    const first = await run.call();
    const second = await run.call();

    assert.equal(first.isError ?? false, false, first.text);
    assert.equal(second.isError, true);
    assert.equal(run.ran.length, 1);
    assert.deepEqual([...run.powerloom.used], ["action-approval-use:Q-7-900"]);
    assert.equal(run.powerloom.items.length, 1);
    assert.deepEqual(run.toolset.actionApprovalWaits(), ["Q-7-001"]);
  });

  it("doesn't run when another call took the same yes first", async (test) => {
    const run = await askingRun(test, () => [question("answered", "Approve")]);

    await run.call();

    const late = await run.call();

    assert.match(late.text, /another call used the yes of Q-7-900/);
    assert.equal(run.ran.length, 1);
  });

  it("keeps the yes when the script never starts, so the next call still has it", async (test) => {
    const run = await askingRun(test, () => [question("answered", "Approve")], { offered: neverStarting("demo", NEEDS_YES) });

    const result = await run.call();

    assert.match(result.text, /DevHub doesn't answer/);
    assert.deepEqual([[...run.powerloom.used], run.powerloom.sent], [[], []]);
  });

  it("waits for the questions earlier runs left open, whether or not it calls the action", async (test) => {
    const run = await askingRun(test, () => [], { openIds: ["Q-7-800"] });

    assert.deepEqual(run.toolset.actionApprovalWaits(), ["Q-7-800"]);
  });

  it("is refused after Reject, a dismissal or an answer no person gave, without asking again", async (test) => {
    for (const rejected of [question("answered", "Reject"), question("dismissed"), question("answered", "Approve", { answeredBy: "auto" })]) {
      const run = await askingRun(test, () => [rejected]);

      const results = [await run.call(), await run.call()];

      assert.deepEqual(results.map((result) => /a person rejected this call in Q-7-900/.test(result.text)), [true, true], rejected.status);
      assert.deepEqual([run.powerloom.sent, run.toolset.actionApprovalWaits(), run.ran], [[], [], []]);
    }
  });

  it("isn't asked about an input too long for a person to read", async (test) => {
    const powerloom = fakeRunPowerLoom(test);
    const requester = { actor: "chat:test", vault: "demo", chatSessionId: "s1" };
    const approver = new ChatActionApprover(scriptedApprovals(() => []), "http://powerloom", requester);

    const outcome = await approver.askToRun(actionOf("demo", { needsPersonYes: true }), { note: "x".repeat(10_001) });

    assert.match(outcome.ok ? "" : outcome.error, /too long to show a person/);
    assert.deepEqual(powerloom.sent, []);
  });

  it("tells the task's next run what a person decided, with the input of an approved call", async (test) => {
    const rows = [
      question("answered", "Approve"),
      question("answered", "Reject", { questionId: "Q-7-901" }),
      question("answered", "Approve", { questionId: "Q-7-902", isUsed: true }),
      question("open", null, { questionId: "Q-7-903" }),
      question("answered", "Approve", { questionId: "Q-7-904", mark: { ...MARK, buildKey: "earlier-code" } }),
    ];
    const run = await askingRun(test, () => rows);

    const blocks = await run.firstMessageBlocks();

    assert.match(blocks, /Q-7-900: a person approved your call of custom_user-echo\. Call it once with exactly this input: \{"id":7\}/);
    assert.match(blocks, /Q-7-901: a person rejected your call/);
    assert.doesNotMatch(blocks, /Q-7-902|Q-7-903|Q-7-904/);
  });
});

describe("a chat's approval question", () => {
  it("tells a rejection once, then asks again", async (test) => {
    const powerloom = fakeRunPowerLoom(test);
    let isUsed = false;
    const rows = () => [question("answered", "Reject", { isUsed })];
    const approver = new ChatActionApprover(scriptedApprovals(rows), "http://powerloom", { actor: "chat:test", vault: "demo", chatSessionId: "s1" });
    const action = actionOf("demo", { needsPersonYes: true });

    const told = await approver.askToRun(action, { id: 7 });

    isUsed = true;

    const again = await approver.askToRun(action, { id: 7 });

    assert.match(told.ok ? "" : told.error, /you rejected this call in Q-7-900/);
    assert.match(again.ok ? "" : again.error, /Answer Q-7-001 in PowerLoom/);
    assert.equal(powerloom.items.length, 1);
  });
});

describe("the hash of a call's input", () => {
  it("ignores the order of keys, nested too, and nothing else", () => {
    const hash = inputHashOf({ a: 1, b: { c: [1, 2], d: "x" } });

    assert.equal(inputHashOf({ b: { d: "x", c: [1, 2] }, a: 1 }), hash);
    assert.notEqual(inputHashOf({ a: 1, b: { c: [2, 1], d: "x" } }), hash);
    assert.notEqual(inputHashOf({ a: "1", b: { c: [1, 2], d: "x" } }), hash);
  });
});
