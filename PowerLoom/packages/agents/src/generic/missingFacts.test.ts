import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { localItem, PowerLoomDb } from "@powerloom/db";
import { fakePowerLoom } from "../outputs/fakePowerLoom";
import type { ResultDraft } from "../result/models/ResultDraft";
import { askAboutMissingFacts, factsOfResult, missingFactsOf, missingFactsTask, summaryOfResult } from "./missingFacts";

type ItemRow = typeof localItem.$inferSelect;

function result(body: string): ResultDraft {
  return { status: "blocked", body, data: null, evidence: [], waitingFor: [] };
}

const BLOCKED = result("Blocked: lacks the deployed pin and the X12 limit\n\n- deployed PVS pin for Production 7.266\n- X12 fail-fast limit\n\n## Details\n\n- a log line\n- another log line");

describe("the question a blocked run with nothing to wait for becomes (KI-016, WWW-021)", () => {
  it("states the reason once: no 'Blocked:' repeated in front of the run's own words", () => {
    assert.equal(summaryOfResult(BLOCKED), "lacks the deployed pin and the X12 limit");
    assert.equal(summaryOfResult(result("# Partial - the search was cut short")), "the search was cut short");
  });

  it("lists the missing facts from the summary part only, not the details", () => {
    assert.deepEqual(factsOfResult(BLOCKED), ["deployed PVS pin for Production 7.266", "X12 fail-fast limit"]);
  });

  it("is a question for a person with the choice to go on with assumptions, recommended while that is still safe", () => {
    const task = missingFactsTask({ id: "AT-39262-001" }, missingFactsOf(BLOCKED), true);

    assert.deepEqual([task.assignee, task.kind, task.title], ["user", "question", "AT-39262-001 lacks facts to go on"]);
    assert.deepEqual(task.options, ["Go on with stated assumptions", "Stop until I provide the facts"]);
    assert.equal(task.recommended, "Go on with stated assumptions");
    assert.match(task.reason, /^Missing: deployed PVS pin for Production 7\.266; X12 fail-fast limit$/);
    assert.equal(task.blocking, true);
  });

  it("stops recommending the assumption once the task went on that way twice, so a person decides", () => {
    assert.equal(missingFactsTask({ id: "AT-1" }, missingFactsOf(BLOCKED), false).recommended, null);
  });

  it("falls back to the summary when the result lists no facts, and keeps the texts within the question limits", () => {
    const task = missingFactsTask({ id: "AT-1" }, missingFactsOf(result("Blocked: " + "x".repeat(500))), true);

    assert.match(task.reason, /^Missing: x+/);
    assert.equal(task.goal.length <= 300 && task.reason.length <= 300, true);
  });

  const row = { id: "AT-7-001", pbiId: 7, vault: "work", data: {} } as unknown as ItemRow;

  afterEach(() => mock.restoreAll());

  // The earlier questions of the task (none), then the status the created question has once PowerLoom wrote it.
  function questionsDb(statusAfterCommit: string) {
    const answers = [[], [{ status: statusAfterCommit }]];
    const db = { select: () => ({ from: () => ({ where: async () => answers.shift() }) }) } as unknown as PowerLoomDb;

    const powerloom = fakePowerLoom({ results: [{ ids: ["Q-7-002"], created: [true] }] });

    mock.method(globalThis, "fetch", powerloom.fetcher);

    return { db, powerloom };
  }

  function sentItems(powerloom: ReturnType<typeof fakePowerLoom>) {
    return (powerloom.steps[0].outputs[0].payload as { items: Record<string, any>[] }).items;
  }

  it("sends the question under the task with the answer PowerLoom applies at once on an Auto flow", async () => {
    const { db, powerloom } = questionsDb("answered");

    const asked = await askAboutMissingFacts({ db, powerloomUrl: "http://powerloom.test" }, { ...row, data: { runConfig: { approval: "auto" } } } as ItemRow, 11, missingFactsOf(BLOCKED));
    const [item] = sentItems(powerloom);

    assert.deepEqual(asked, { id: "Q-7-002", isAnswered: true });
    assert.deepEqual([item.kind, item.parentId, item.title], ["question", "AT-7-001", "AT-7-001 lacks facts to go on"]);
    assert.equal(item.autoAnswer.data.assumption.option, "Go on with stated assumptions");
    assert.deepEqual(item.autoAnswer.data.answer.values, { answer: "Go on with stated assumptions" });
    assert.deepEqual(item.data.form.fields.map((field: { kind: string; options: string[] }) => [field.kind, field.options]), [["buttons", ["Go on with stated assumptions", "Stop until I provide the facts"]]]);
  });

  it("answers nothing on Auto when the run left a choice only the user makes open", async () => {
    const { db, powerloom } = questionsDb("open");

    await askAboutMissingFacts({ db, powerloomUrl: "http://powerloom.test" }, { ...row, data: { runConfig: { approval: "auto" } } } as ItemRow, 11, { ...missingFactsOf(BLOCKED), userDecides: true });
    const [item] = sentItems(powerloom);

    assert.deepEqual([item.autoAnswer, item.data.userDecides], [null, true]);
  });

  it("leaves the question open for a person on an Ask flow", async () => {
    const { db, powerloom } = questionsDb("open");

    const asked = await askAboutMissingFacts({ db, powerloomUrl: "http://powerloom.test" }, row, 11, missingFactsOf(BLOCKED));

    assert.equal(sentItems(powerloom).length, 1);
    assert.equal(sentItems(powerloom)[0].autoAnswer, null);
    assert.equal(asked?.isAnswered, false);
  });
});
