import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { RunHandoff } from "@powerloom/core";
import { localItem, type PowerLoomDb } from "@powerloom/db";
import { PgDialect } from "drizzle-orm/pg-core";
import { fakePowerLoom } from "../outputs/fakePowerLoom";
import { fakeTaskStatusApi, routedFetch } from "../tasks/fakeTaskStatusApi";
import type { ResultDraft } from "../result/models/ResultDraft";
import type { WriterSettlement } from "../toolset/models/WriterSettlement";
import { decideSettlement, settleTask, unfinishedReason, type SettlementInput } from "./settleTask";

function result(status: ResultDraft["status"], body = "# Summary line", waitingFor: string[] = []): ResultDraft {
  return { status, body, data: null, evidence: [], waitingFor };
}

function input(overrides: Partial<SettlementInput>): SettlementInput {
  return { outcome: "success", result: result("complete"), handoffs: [], openWaitingFor: [], writers: [], ...overrides };
}

const ask = (toItemId: string): RunHandoff => ({ intent: "ask", toItemId });
const carryOn = (toItemId: string, intent: RunHandoff["intent"] = "continue"): RunHandoff => ({ intent, toItemId });

describe("decideSettlement", () => {
  it("holds the task for a question that approves an action's call, whatever else the run did", () => {
    const settled = decideSettlement(input({ result: result("complete"), handoffs: [carryOn("DT-1-002"), ask("Q-1-001")], actionApprovalWaits: ["Q-1-001"] }));

    assert.deepEqual(settled, { kind: "wait", ids: ["Q-1-001"], reason: "Waiting for your approval of an action it wants to run" });
  });

  it("ends a complete run with every promised output done", () => {
    assert.deepEqual(decideSettlement(input({})), { kind: "done" });
  });

  it("blocks a complete run without the output its writer promised", () => {
    const settled = decideSettlement(input({ writers: [{ kind: "missing", output: "a test report (write_test_report)" }] }));

    assert.equal(settled.kind, "block");
    assert.match(settled.kind === "block" ? settled.reason : "", /reported complete without a test report \(write_test_report\)/);
  });

  it("lets a blocked refinement wait for the existing question it names, instead of ending done", () => {
    const settled = decideSettlement(input({ result: result("blocked", "Waits for Q-1-004", ["Q-1-004"]), openWaitingFor: ["Q-1-004"] }));

    assert.deepEqual(settled, { kind: "wait", ids: ["Q-1-004"], reason: null });
  });

  it("keeps a budget stop for the user's Re-run, with what it asked remembered", () => {
    const settled = decideSettlement(input({ outcome: "budget-exceeded", result: result("partial", "x", ["Q-1-004"]), handoffs: [ask("AT-1-002")], openWaitingFor: ["Q-1-004"] }));

    assert.deepEqual(settled, { kind: "budget", dependsOn: ["AT-1-002", "Q-1-004"] });
  });

  it("blocks for a writer's reason only a person settles, even with a carry-on hand-off and a complete result", () => {
    const settled = decideSettlement(input({ handoffs: [carryOn("DT-1-002")], writers: [{ kind: "blocked", reason: "HT-1-003 was cancelled: the review never approved the plan" }] }));

    assert.deepEqual(settled, { kind: "block", reason: "HT-1-003 was cancelled: the review never approved the plan" });
  });

  it("waits for a writer's own items rather than what the run asked", () => {
    const settled = decideSettlement(input({ result: result("partial"), handoffs: [ask("Q-1-001"), ask("AT-1-002")], writers: [{ kind: "waits", ids: ["Q-1-001"], reason: "The test waits for its blocking items" }] }));

    assert.deepEqual(settled, { kind: "wait", ids: ["Q-1-001"], reason: "The test waits for its blocking items" });
  });

  it("holds the task for a writer's blockers even when write_result says complete", () => {
    const blockedTest = decideSettlement(input({ handoffs: [ask("Q-1-001")], writers: [{ kind: "waits", ids: ["Q-1-001"], reason: "The test waits for its blocking items" }] }));

    assert.deepEqual(blockedTest, { kind: "wait", ids: ["Q-1-001"], reason: "The test waits for its blocking items" });
  });

  it("waits for what an ask hand-off went to, even when write_result says complete", () => {
    const partial = decideSettlement(input({ result: result("partial"), handoffs: [ask("AT-1-002")] }));
    const complete = decideSettlement(input({ handoffs: [ask("Q-1-006"), ask("HT-1-007")] }));

    assert.deepEqual(partial, { kind: "wait", ids: ["AT-1-002"], reason: "Waiting for what it asked" });
    assert.deepEqual(complete, { kind: "wait", ids: ["Q-1-006", "HT-1-007"], reason: "Waiting for what it asked" });
  });

  it("waits for the approval of a flow's worker, even when the run handed work on or says complete", () => {
    const waiting = { kind: "wait", ids: ["Q-1-006"], reason: "Waiting for your approval of an agent it wants to call" };

    assert.deepEqual(decideSettlement(input({ handoffs: [ask("Q-1-006")], approvalWaits: ["Q-1-006"] })), waiting);
    assert.deepEqual(decideSettlement(input({ handoffs: [carryOn("DT-1-002"), ask("Q-1-006")], approvalWaits: ["Q-1-006"] })), waiting);
    assert.deepEqual(decideSettlement(input({ result: result("blocked"), approvalWaits: ["Q-1-006"] })), waiting);
  });

  it("keeps an approval question among what a budget stop or a writer waits for, and lets a writer's block stand", () => {
    const budget = decideSettlement(input({ outcome: "budget-exceeded", approvalWaits: ["Q-1-006"] }));
    const writer = decideSettlement(input({ writers: [{ kind: "waits", ids: ["Q-1-001"], reason: "The test waits for its blocking items" }], approvalWaits: ["Q-1-006"] }));
    const blocked = decideSettlement(input({ writers: [{ kind: "blocked", reason: "A person settles it" }], approvalWaits: ["Q-1-006"] }));

    assert.deepEqual(budget, { kind: "budget", dependsOn: ["Q-1-006"] });
    assert.deepEqual(writer, { kind: "wait", ids: ["Q-1-001", "Q-1-006"], reason: "The test waits for its blocking items" });
    assert.deepEqual(blocked, { kind: "block", reason: "A person settles it" });
  });

  it("lets planning without a plan wait for the questions it handed to a person", () => {
    const settled = decideSettlement(input({ result: result("blocked", "Needs the cut-off"), handoffs: [ask("Q-1-006")] }));

    assert.deepEqual(settled, { kind: "wait", ids: ["Q-1-006"], reason: "Waiting for what it asked" });
  });

  it("can release ready test cases after approval, then wait for a reused refinement on the remaining cases", () => {
    const approval = decideSettlement(input({ result: result("partial"), handoffs: [ask("Q-1-001"), ask("RT-1-002")], writers: [{ kind: "waits", ids: ["Q-1-001"], reason: "Approve the ready cases" }] }));

    assert.deepEqual(approval, { kind: "wait", ids: ["Q-1-001"], reason: "Approve the ready cases" });

    const afterReadyCases = decideSettlement(input({ result: result("partial", "AC 1 passed; AC 2 still needs data", ["RT-1-002"]), openWaitingFor: ["RT-1-002"] }));

    assert.deepEqual(afterReadyCases, { kind: "wait", ids: ["RT-1-002"], reason: null });
  });

  it("ends done when a hand-off carries the work on, reviews it or returns it, whatever the status", () => {
    for (const intent of ["continue", "review", "return"] as const) {
      assert.deepEqual(decideSettlement(input({ result: result("partial"), handoffs: [ask("HT-1-003"), carryOn("RT-1-005", intent)] })), { kind: "done" }, intent);
    }
  });

  it("does not let a carry-on hand-off cover another writer's missing output or blockers", () => {
    const followUp = carryOn("RT-1-005");
    const noReport = decideSettlement(input({ handoffs: [followUp], writers: [{ kind: "missing", output: "a test report (write_test_report)" }] }));
    const testBlockers = decideSettlement(input({ handoffs: [followUp], writers: [{ kind: "waits", ids: ["Q-1-006"], reason: "The test waits for its blocking items" }] }));

    assert.equal(noReport.kind, "block");
    assert.deepEqual(testBlockers, { kind: "wait", ids: ["Q-1-006"], reason: "The test waits for its blocking items" });
  });

  it("ends a complete run done when its plain task_create tasks hold nothing", () => {
    assert.deepEqual(decideSettlement(input({ handoffs: [] })), { kind: "done" });
  });

  it("blocks a complete run that never made a hand-off its run config requires, naming the call", () => {
    const settled = decideSettlement(input({ owedHandoffs: ["implement"] }));

    assert.equal(settled.kind, "block");
    assert.match(settled.kind === "block" ? settled.reason : "", /reported complete without the hand-off to implement \(hand_off to implement, intent continue\)/);
  });

  it("doesn't let another hand-off stand in for the required one", () => {
    const settled = decideSettlement(input({ handoffs: [carryOn("HT-1-002", "review")], owedHandoffs: ["implement"] }));

    assert.equal(settled.kind, "block");
  });

  it("ends done a run that made the required hand-off, and waits instead when the run only asked", () => {
    assert.deepEqual(decideSettlement(input({ handoffs: [carryOn("XT-1-004")], owedHandoffs: [] })), { kind: "done" });
    assert.deepEqual(decideSettlement(input({ handoffs: [ask("RT-1-005")], owedHandoffs: ["implement"] })), { kind: "wait", ids: ["RT-1-005"], reason: "Waiting for what it asked" });
  });

  it("names a required hand-off once when a writer already misses it", () => {
    const settled = decideSettlement(input({ owedHandoffs: ["implement"], writers: [{ kind: "missing", output: "the implementation task (hand_off to implement, intent continue)" }] }));

    assert.equal(settled.kind, "block");
    assert.equal((settled.kind === "block" ? settled.reason : "").match(/hand_off to implement/g)?.length, 1);
  });

  it("releases an unfinished run that names only items closed already, instead of blocking it for a person", () => {
    const settled = decideSettlement(input({ result: result("blocked", "Waiting for HT-26885-003", ["HT-26885-003"]), closedWaitingFor: ["HT-26885-003"] }));

    assert.deepEqual(settled, { kind: "release", closed: ["HT-26885-003"] });
  });

  it("waits only for the open items when the run names closed ones too, and ends a complete run done", () => {
    const partial = decideSettlement(input({ result: result("partial", "x", ["HT-1-003", "Q-1-004"]), openWaitingFor: ["Q-1-004"], closedWaitingFor: ["HT-1-003"] }));
    const complete = decideSettlement(input({ result: result("complete", "x", ["HT-1-003"]), closedWaitingFor: ["HT-1-003"] }));

    assert.deepEqual(partial, { kind: "wait", ids: ["Q-1-004"], reason: null });
    assert.deepEqual(complete, { kind: "done" });
  });

  it("turns a blocked run with nothing to wait for into a question that lists what it lacks (KI-016)", () => {
    const settled = decideSettlement(input({ result: result("blocked", "# Blocked: lacks the deployed pin\n\n- the deployed PVS pin\n- the X12 fail-fast limit\n\n## Details\n\n- a log line") }));

    assert.deepEqual(settled, { kind: "ask", missing: { summary: "lacks the deployed pin", facts: ["the deployed PVS pin", "the X12 fail-fast limit"] } });
  });

  it("states a partial run's reason once, without the status word repeated", () => {
    const reason = unfinishedReason(result("partial", "Partial: the search was cut short"));

    assert.equal(reason, "The run ended partial with nothing to wait for: the search was cut short. Settle what it names, then Re-run.");
  });

  it("still blocks a run that ended without any result", () => {
    assert.deepEqual(decideSettlement(input({ result: null })), { kind: "block", reason: "The run ended without a result. Re-run it." });
  });
});

const OPEN = ["open", "in-progress", "blocked", "draft"];

// The items by id with their status and the task's own row: each select answers from the items whose ids its predicate names (the
// task itself never counts, as the queries leave it out). What the settlement writes goes to PowerLoom's API, recorded in `calls`.
function settlingDb(task: Record<string, unknown>, statuses: Record<string, string>) {
  const dialect = new PgDialect();
  const named = (predicate: never) => dialect.sqlToQuery(predicate).params.filter((param): param is string => typeof param === "string" && param in statuses);
  const rowsOf = (shape: Record<string, unknown> | undefined, predicate: never) => {
    if (!shape) {
      return [task];
    }

    const ids = named(predicate);

    return "status" in shape ? ids.filter((id) => !OPEN.includes(statuses[id])).map((id) => ({ id, status: statuses[id] })) : ids.filter((id) => OPEN.includes(statuses[id])).map((id) => ({ id }));
  };
  const db = {
    select: (shape?: Record<string, unknown>) => ({ from: (table: unknown) => ({ where: (predicate: never) => {
      const rows = table === localItem ? rowsOf(shape, predicate) : [];

      return Object.assign(Promise.resolve(rows), { orderBy: async () => rows });
    } }) }),
  } as unknown as PowerLoomDb;
  const api = fakeTaskStatusApi();

  mock.method(globalThis, "fetch", routedFetch(api.fetcher, fakePowerLoom({ results: [{ ids: ["Q-26885-001"], created: [true] }] }).fetcher));

  return { db, deps: { db, powerloomUrl: "http://powerloom.test" }, calls: api.calls };
}

const TASK = { id: "XT-26885-004", status: "in-progress", data: {}, heldBy: [] } as never;
const testWaits = (ids: string[]): WriterSettlement => ({ kind: "waits", ids, reason: "The test waits for its blocking items" });

describe("settleTask", () => {
  afterEach(() => mock.restoreAll());

  it("puts a task back to open without a hold when everything its run named is done already", async () => {
    const { deps, calls } = settlingDb(TASK, { "HT-26885-003": "done" });

    const settled = await settleTask(deps, TASK, 7, { outcome: "success", result: result("blocked", "Waiting for HT-26885-003", ["HT-26885-003"]), writers: [] });

    assert.deepEqual(settled, { kind: "release", closed: ["HT-26885-003"] });
    assert.deepEqual(calls, [{ action: "settle", taskId: "XT-26885-004", body: { kind: "release", runId: 7, ids: ["HT-26885-003"], reason: null } }]);
  });

  it("waits only for a writer's items that are still open, and for none once all are closed", async () => {
    const statuses = { "Q-1-001": "answered", "Q-1-002": "open" };
    const some = settlingDb(TASK, statuses);
    const none = settlingDb(TASK, statuses);

    const waiting = await settleTask(some.deps, TASK, 7, { outcome: "success", result: result("partial"), writers: [testWaits(["Q-1-001", "Q-1-002"])] });
    const released = await settleTask(none.deps, TASK, 7, { outcome: "success", result: result("partial"), writers: [testWaits(["Q-1-001"])] });

    assert.deepEqual(waiting, { kind: "wait", ids: ["Q-1-002"], reason: "The test waits for its blocking items" });
    assert.deepEqual(released, { kind: "release", closed: ["Q-1-001"] });
  });

  const BLOCKED_RESULT = result("blocked", "Blocked: lacks the deployed pin\n\n- the deployed PVS pin");

  it("asks a question for a run blocked with nothing to wait for, and waits for it (KI-016)", async () => {
    const { deps, calls } = settlingDb(TASK, { "Q-26885-001": "open" });

    const settled = await settleTask(deps, TASK, 7, { outcome: "success", result: BLOCKED_RESULT, writers: [] });

    assert.equal(settled.kind, "ask");
    assert.deepEqual(calls, [{ action: "settle", taskId: "XT-26885-004", body: { kind: "wait", runId: 7, ids: ["Q-26885-001"], reason: "It lacks facts to go on" } }]);
  });

  it("goes on with the assumption at once on an Auto flow: the question is answered and the task is released", async () => {
    const auto = { ...(TASK as object), data: { runConfig: { approval: "auto" } } } as never;
    const { deps, calls } = settlingDb(auto, { "Q-26885-001": "answered" });

    await settleTask(deps, auto, 7, { outcome: "success", result: BLOCKED_RESULT, writers: [] });

    assert.deepEqual(calls, [{ action: "settle", taskId: "XT-26885-004", body: { kind: "release", runId: 7, ids: ["Q-26885-001"], reason: null } }]);
  });

  it("still blocks a run that ended without a result", async () => {
    const { deps, calls } = settlingDb(TASK, {});

    await settleTask(deps, TASK, 7, { outcome: "success", result: null, writers: [] });

    assert.deepEqual(calls.map((call) => [call.action, call.body.outcome, call.body.reason]), [["end", "blocked", "The run ended without a result. Re-run it."]]);
  });
});
