import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { localItem } from "@powerloom/db";
import type { ResultDraft } from "../result/models/ResultDraft";
import { fakeFlowDb } from "../taskCreation/fakeFlowDb";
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

  it("creates the question under the task, answered at once on an Auto flow", async () => {
    const { db, saved, updated } = fakeFlowDb({ definition: { nodes: [], edges: [] } });

    const asked = await askAboutMissingFacts(db, { ...row, data: { runConfig: { approval: "auto" } } } as ItemRow, 11, missingFactsOf(BLOCKED));

    assert.equal(asked !== null, true);
    assert.deepEqual([saved[0].kind, saved[0].parentId, saved[0].title], ["question", "AT-7-001", "AT-7-001 lacks facts to go on"]);
    assert.equal(updated.some((entry) => (entry as { data?: { assumption?: unknown } }).data?.assumption !== undefined), true);
  });

  it("leaves the question open for a person on an Ask flow", async () => {
    const { db, saved, updated } = fakeFlowDb({ definition: { nodes: [], edges: [] } });

    await askAboutMissingFacts(db, row, 11, missingFactsOf(BLOCKED));

    assert.equal(saved.length, 1);
    assert.equal(updated.length, 0);
  });
});
