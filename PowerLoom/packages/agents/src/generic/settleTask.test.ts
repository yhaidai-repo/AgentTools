import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { RunHandoff } from "@powerloom/core";
import { agentRun, localItem, type PowerLoomDb } from "@powerloom/db";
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

  it("runs a task again whose writer did a part of its work and has more (a regression batch), whatever the result says", () => {
    const again: WriterSettlement = { kind: "again", reason: "The regression has cases left for its next run" };

    assert.deepEqual(decideSettlement(input({ writers: [again] })), { kind: "rerun", partialResults: 0 });
    assert.deepEqual(decideSettlement(input({ result: result("partial"), writers: [again] })), { kind: "rerun", partialResults: 0 });
  });

  it("lets a budget stop, a writer's block and a writer's wait come before running again", () => {
    const again: WriterSettlement = { kind: "again", reason: "more" };

    assert.equal(decideSettlement(input({ outcome: "budget-exceeded", writers: [again] })).kind, "budget");
    assert.equal(decideSettlement(input({ writers: [again, { kind: "blocked", reason: "cancelled" }] })).kind, "block");
    assert.equal(decideSettlement(input({ writers: [again, { kind: "waits", ids: ["Q-1-001"], reason: "w" }] })).kind, "wait");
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

  it("keeps a budget stop for the user's Continue, with what it asked remembered", () => {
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

    assert.equal(reason, "The run ended partial with nothing to wait for: the search was cut short. Settle what it names, then Continue.");
  });

  it("still blocks a run that ended without any result", () => {
    assert.deepEqual(decideSettlement(input({ result: null })), { kind: "block", reason: "The run ended without a result. Continue it." });
  });

  const PARTIAL = result("partial", "Partial: the GIF rendered and passed its gate\n\n- the 7 earlier screenshots");

  it("runs a first partial result with nothing to wait for once more", () => {
    assert.deepEqual(decideSettlement(input({ result: PARTIAL })), { kind: "rerun", partialResults: 1 });
  });

  it("asks what is done and what is missing when the re-run ends partial too", () => {
    const settled = decideSettlement(input({ result: PARTIAL, earlierPartials: 1 }));

    assert.deepEqual(settled, { kind: "ask-partial", partialResults: 2, partial: { done: "the GIF rendered and passed its gate", undelivered: [], missing: ["the 7 earlier screenshots"], blockReason: unfinishedReason(PARTIAL) } });
  });

  it("names a missing promised output and a missing required hand-off apart, as what keeps the result from being accepted", () => {
    const settled = decideSettlement(input({ result: PARTIAL, writers: [{ kind: "missing", output: "a ready demonstration guide (write_demonstration)" }], owedHandoffs: ["implement"], earlierPartials: 1 }));
    const undelivered = settled.kind === "ask-partial" ? settled.partial.undelivered : [];

    assert.equal(undelivered.length, 2);
    assert.equal(undelivered[0], "a ready demonstration guide (write_demonstration)");
    assert.match(undelivered[1], /hand_off to implement/);
  });

  it("blocks a third partial result with the reason, and every later one", () => {
    for (const earlierPartials of [2, 3]) {
      assert.deepEqual(decideSettlement(input({ result: PARTIAL, earlierPartials })), { kind: "block", reason: unfinishedReason(PARTIAL), partialResults: earlierPartials + 1 });
    }
  });

  it("settles a partial result that hands off or waits as before, whatever came earlier", () => {
    const handedOn = decideSettlement(input({ result: PARTIAL, handoffs: [carryOn("RT-1-005")], earlierPartials: 1 }));
    const waiting = decideSettlement(input({ result: PARTIAL, openWaitingFor: ["Q-1-004"], earlierPartials: 1 }));
    const asked = decideSettlement(input({ result: PARTIAL, handoffs: [ask("AT-1-002")] }));
    const released = decideSettlement(input({ result: PARTIAL, closedWaitingFor: ["HT-1-003"] }));
    const lacking = decideSettlement(input({ result: PARTIAL, handoffs: [carryOn("RT-1-005")], writers: [{ kind: "missing", output: "a test report (write_test_report)" }] }));

    assert.deepEqual([handedOn, waiting, asked, released], [
      { kind: "done" },
      { kind: "wait", ids: ["Q-1-004"], reason: null },
      { kind: "wait", ids: ["AT-1-002"], reason: "Waiting for what it asked" },
      { kind: "release", closed: ["HT-1-003"] },
    ]);
    assert.deepEqual(lacking, { kind: "block", reason: unfinishedReason(PARTIAL) });
  });
});

const OPEN = ["open", "in-progress", "blocked", "draft"];

// The items by id with their status and the task's own row: each select answers from the items whose ids its predicate names (the
// task itself never counts, as the queries leave it out). `previousRunId` is the task's last successful run before this one, and
// `previousRunQueries` what asked for it. What the settlement writes goes to PowerLoom's API, recorded in `calls`.
function settlingDb(task: Record<string, unknown>, statuses: Record<string, string>, previousRunId?: number) {
  const dialect = new PgDialect();
  const named = (predicate: never) => dialect.sqlToQuery(predicate).params.filter((param): param is string => typeof param === "string" && param in statuses);
  const rowsOf = (shape: Record<string, unknown> | undefined, predicate: never) => {
    if (!shape) {
      return [task];
    }

    const ids = named(predicate);

    return "status" in shape ? ids.filter((id) => !OPEN.includes(statuses[id])).map((id) => ({ id, status: statuses[id] })) : ids.filter((id) => OPEN.includes(statuses[id])).map((id) => ({ id }));
  };
  const previousRunQueries: unknown[][] = [];
  const previousRunsOf = (predicate: never) => {
    previousRunQueries.push(dialect.sqlToQuery(predicate).params);

    return previousRunId === undefined ? [] : [{ id: previousRunId }];
  };
  const db = {
    select: (shape?: Record<string, unknown>) => ({ from: (table: unknown) => ({ where: (predicate: never) => {
      const ofItems = table === localItem ? rowsOf(shape, predicate) : [];
      const rows: unknown[] = table === agentRun ? previousRunsOf(predicate) : ofItems;
      const ordered = () => Object.assign(Promise.resolve(rows), { limit: async () => rows });

      return Object.assign(Promise.resolve(rows), { orderBy: ordered });
    } }) }),
  } as unknown as PowerLoomDb;
  const api = fakeTaskStatusApi();
  const powerloom = fakePowerLoom({ results: [{ ids: ["Q-26885-001"], created: [true] }] });

  mock.method(globalThis, "fetch", routedFetch(api.fetcher, powerloom.fetcher));

  return { db, deps: { db, powerloomUrl: "http://powerloom.test" }, calls: api.calls, powerloom, previousRunQueries };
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

  it("reopens a task that runs again through the release, counting no partial result (the API's rerun needs a count of 1)", async () => {
    const { deps, calls } = settlingDb(TASK, {});

    const settled = await settleTask(deps, TASK, 7, { outcome: "success", result: result("complete"), writers: [{ kind: "again", reason: "more" }] });

    assert.deepEqual(settled, { kind: "rerun", partialResults: 0 });
    assert.deepEqual(calls, [{ action: "settle", taskId: "XT-26885-004", body: { kind: "release", runId: 7, ids: ["XT-26885-004"], reason: null } }]);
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

    assert.deepEqual(calls.map((call) => [call.action, call.body.outcome, call.body.reason]), [["end", "blocked", "The run ended without a result. Continue it."]]);
  });

  const PARTIAL_RESULT = result("partial", "Partial: the GIF rendered\n\n- the 7 earlier screenshots");
  const AUTO = { runConfig: { approval: "auto" } };
  const partialTask = (data: object) => ({ ...(TASK as object), data }) as never;
  const counted = (kind: string, runId: number, partialResults: number) => ({ action: "settle", taskId: "XT-26885-004", body: { kind, runId, ids: [], reason: null, partialResults } });

  function settlePartialRun(deps: Parameters<typeof settleTask>[0], task: never, runId: number) {
    return settleTask(deps, task, runId, { outcome: "success", result: PARTIAL_RESULT, writers: [] });
  }

  function askedItem(powerloom: ReturnType<typeof fakePowerLoom>) {
    return (powerloom.steps[0].outputs[0].payload as { items: Record<string, any>[] }).items[0];
  }

  it("re-runs a first partial result once, without ending the task or counting a failure", async () => {
    const { deps, calls, powerloom } = settlingDb(TASK, {});

    const settled = await settlePartialRun(deps, TASK, 7);

    assert.deepEqual(settled, { kind: "rerun", partialResults: 1 });
    assert.deepEqual(calls, [counted("rerun", 7, 1)]);
    assert.equal(powerloom.steps.length, 0);
  });

  it("asks with the three choices when the re-run ends partial too, and waits for the answer", async () => {
    const task = partialTask({ partialResults: { runId: 7, count: 1 } });
    const { deps, calls, powerloom, previousRunQueries } = settlingDb(task, { "Q-26885-001": "open" }, 7);

    await settlePartialRun(deps, task, 9);

    const item = askedItem(powerloom);

    assert.deepEqual(previousRunQueries, [["XT-26885-004", "success", 9]]);
    assert.deepEqual(calls, [counted("partial", 9, 2), { action: "settle", taskId: "XT-26885-004", body: { kind: "wait", runId: 9, ids: ["Q-26885-001"], reason: "It ended partial again" } }]);
    assert.deepEqual([item.kind, item.parentId, item.title, item.autoAnswer], ["question", "XT-26885-004", "XT-26885-004 ended partial", null]);
    assert.match(item.body, /Done: the GIF rendered$/);
    assert.equal(item.data.why, "Missing: the 7 earlier screenshots");
    assert.deepEqual(item.data.options, ["Continue to finish it", "Accept it as it is", "Cancel the task"]);
    assert.equal(item.data.recommended, "Continue to finish it");
    assert.deepEqual(item.data.partialResult, { runId: 9, blockReason: unfinishedReason(PARTIAL_RESULT) });
  });

  it("offers only Continue and Cancel while a promised output is missing, and says why", async () => {
    const task = partialTask({ partialResults: { runId: 7, count: 1 } });
    const { deps, powerloom } = settlingDb(task, { "Q-26885-001": "open" }, 7);

    await settleTask(deps, task, 9, { outcome: "success", result: PARTIAL_RESULT, writers: [{ kind: "missing", output: "a test report (write_test_report)" }] });

    const item = askedItem(powerloom);

    assert.deepEqual(item.data.options, ["Continue to finish it", "Cancel the task"]);
    assert.deepEqual(item.data.form.fields[0].options, ["Continue to finish it", "Cancel the task"]);
    assert.equal(item.data.recommended, "Continue to finish it");
    assert.match(item.body, /Accept isn't offered: a promised output or a required hand-off is missing\. Done: the GIF rendered$/);
    assert.equal(item.data.why, "Missing: a test report (write_test_report); the 7 earlier screenshots");
  });

  it("takes Continue once on an Auto flow: the question is answered and the task released", async () => {
    const task = partialTask({ ...AUTO, partialResults: { runId: 7, count: 1 } });
    const { deps, calls, powerloom } = settlingDb(task, { "Q-26885-001": "answered" }, 7);

    await settlePartialRun(deps, task, 9);

    assert.deepEqual(askedItem(powerloom).autoAnswer.data.answer.values, { answer: "Continue to finish it" });
    assert.deepEqual(calls, [counted("partial", 9, 2), { action: "settle", taskId: "XT-26885-004", body: { kind: "release", runId: 9, ids: ["Q-26885-001"], reason: null } }]);
  });

  it("blocks a third partial result on an Auto flow instead of asking or running again", async () => {
    const task = partialTask({ ...AUTO, partialResults: { runId: 9, count: 2 } });
    const { deps, calls, powerloom } = settlingDb(task, {}, 9);

    await settlePartialRun(deps, task, 11);

    assert.deepEqual(calls.map((call) => [call.action, call.body.kind ?? call.body.outcome]), [["settle", "partial"], ["end", "blocked"]]);
    assert.equal(calls[1].body.reason, unfinishedReason(PARTIAL_RESULT));
    assert.equal(powerloom.steps.length, 0);
  });

  it("starts a new count when a run ended another way since the last partial result", async () => {
    const task = partialTask({ partialResults: { runId: 7, count: 2 } });
    const { deps, calls } = settlingDb(task, {}, 9);

    await settlePartialRun(deps, task, 11);

    assert.deepEqual(calls, [counted("rerun", 11, 1)]);
  });
});
