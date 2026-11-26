import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PgDialect } from "drizzle-orm/pg-core";
import { handoff, planningSnapshot, type PowerLoomDb, type localItem, type workItem } from "@powerloom/db";
import type { WorkTarget } from "../work/models/WorkTarget";
import { workContentHash } from "../work/workTarget";
import { loadReviewOutcome } from "./loadReviewOutcome";

type ItemRow = typeof localItem.$inferSelect;

const APPROVED = "### 1. Review the plan and decide\n\n`approve`\n\n### 2. Check the facts and assumptions it rests on\n\nok";

const ROOT = { id: "TT-001", vault: "personal", title: "Export orders", body: "As CSV", data: { doneWhen: "One row per order" } } as unknown as ItemRow;
const TASK_TARGET: WorkTarget = { kind: "task", root: ROOT };
const PBI_TARGET: WorkTarget = { kind: "pbi", pbi: { adoId: 7, parentId: null, vault: "demo", contentHash: "pbi-hash" } as unknown as typeof workItem.$inferSelect, branch: "powerloom/pbi-7", base: null, baseQuestion: null, pullRequests: [] };
const IMPLEMENTATION_TASK = { id: "XT-004", data: { dependsOn: ["HT-002"] } } as unknown as ItemRow;

const reviewRow = {
  handoff: { id: 1, fromTaskId: "DT-001", fromAgent: "planning", fromRunId: 41, toKind: "human", toItemId: "HT-002", intent: "review", gate: "approve", body: "Review the plan.", refs: { results: [], items: [], notes: [] }, status: "closed", createdAt: new Date(), closedAt: new Date() },
  targetStatus: "done",
  targetResolution: APPROVED,
};

// Serves the plan review and the work's latest plan; keeps the where of the plan's query.
function dbWith(plan: { version: number; contentHash: string | null } | null) {
  const planWheres: unknown[] = [];
  const db = {
    select: () => ({
      from: (table: unknown) => (table === handoff
        ? { innerJoin: () => ({ where: () => ({ orderBy: async () => [reviewRow] }) }) }
        : { where: (where: unknown) => { planWheres.push(where); return { orderBy: () => ({ limit: async () => (table === planningSnapshot && plan ? [plan] : []) }) }; } }),
    }),
  } as unknown as PowerLoomDb;

  return { db, planWheres };
}

describe("loadReviewOutcome", () => {
  it("approves a task's plan that was made from the task as it is now, reading the plan stored for the root task", async () => {
    const { db, planWheres } = dbWith({ version: 2, contentHash: workContentHash(TASK_TARGET) });

    const outcome = await loadReviewOutcome(db, IMPLEMENTATION_TASK, TASK_TARGET);

    const { sql, params } = new PgDialect().sqlToQuery(planWheres[0] as Parameters<PgDialect["sqlToQuery"]>[0]);

    assert.deepEqual(outcome, { kind: "approved", reviewId: "HT-002", planVersion: 2 });
    assert.match(sql, /"task_id" = \$1/);
    assert.deepEqual(params, ["TT-001"]);
  });

  it("sends a task changed since its plan back to planning, naming the task", async () => {
    const { db } = dbWith({ version: 2, contentHash: "of-an-older-task" });

    const outcome = await loadReviewOutcome(db, IMPLEMENTATION_TASK, TASK_TARGET);

    assert.deepEqual([outcome.kind, outcome.kind === "replan" ? outcome.reason : ""], ["replan", "the task changed after plan v2 was made"]);
  });

  it("stops a task without a stored plan, naming the task", async () => {
    const { db } = dbWith(null);

    const outcome = await loadReviewOutcome(db, IMPLEMENTATION_TASK, TASK_TARGET);

    assert.deepEqual(outcome, { kind: "blocked", reason: "HT-002 approved, but the task has no stored plan to implement." });
  });

  it("still reads a PBI's plan by the PBI, against the PBI's own hash", async () => {
    const { db, planWheres } = dbWith({ version: 3, contentHash: "pbi-hash" });

    const outcome = await loadReviewOutcome(db, IMPLEMENTATION_TASK, PBI_TARGET);

    const { sql, params } = new PgDialect().sqlToQuery(planWheres[0] as Parameters<PgDialect["sqlToQuery"]>[0]);

    assert.deepEqual(outcome, { kind: "approved", reviewId: "HT-002", planVersion: 3 });
    assert.match(sql, /"pbi_id" = \$1/);
    assert.deepEqual(params, [7]);
  });

  // The run config is the task's: a flow sets approval auto, or a caller of task_create does; nothing asks about a flow.
  it("builds a task's latest plan without a review when the implementation task's run config says approval auto", async () => {
    const { db } = dbWith({ version: 2, contentHash: workContentHash(TASK_TARGET) });
    const noReview = { id: "XT-004", data: { runConfig: { approval: "auto" } } } as unknown as ItemRow;

    const outcome = await loadReviewOutcome(db, noReview, TASK_TARGET);

    assert.deepEqual(outcome, { kind: "approved", reviewId: null, planVersion: 2 });
  });

  it("keeps the review in charge for a run config that says ask, and for a task without one", async () => {
    const { db } = dbWith({ version: 2, contentHash: workContentHash(TASK_TARGET) });
    const asking = { id: "XT-004", data: { dependsOn: ["HT-002"], runConfig: { approval: "ask" } } } as unknown as ItemRow;

    assert.deepEqual(await loadReviewOutcome(db, asking, TASK_TARGET), { kind: "approved", reviewId: "HT-002", planVersion: 2 });
    assert.deepEqual(await loadReviewOutcome(db, IMPLEMENTATION_TASK, TASK_TARGET), { kind: "approved", reviewId: "HT-002", planVersion: 2 });
  });
});
