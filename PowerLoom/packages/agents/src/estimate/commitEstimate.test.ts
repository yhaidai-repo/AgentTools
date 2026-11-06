import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PgDialect } from "drizzle-orm/pg-core";
import { agentRun, pbiEstimate, taskEstimate, type PowerLoomDb } from "@powerloom/db";
import { commitEstimate } from "./commitEstimate";
import type { EstimateDraft } from "./models/EstimateDraft";

const estimate: EstimateDraft = { humanHours: 6, agentHours: 1.5, complexity: 3, confidence: "medium", basis: "one report column" };

function fixture() {
  const dialect = new PgDialect();
  const inserted: { table: unknown; values: any }[] = [];
  let outputs: string[] = [];
  const db = {
    select: () => ({ from: () => ({ where: async () => [{ outputs }] }) }),
    insert: (table: unknown) => ({ values: async (values: any) => { inserted.push({ table, values }); } }),
    update: (table: unknown) => ({ set: (changes: any) => ({ where: async () => {
      if (table === agentRun && changes.outputs) outputs = JSON.parse(dialect.sqlToQuery(changes.outputs).params[0] as string);
    } }) }),
  } as unknown as PowerLoomDb;

  return { db, inserted, outputs: () => outputs };
}

describe("commitEstimate", () => {
  it("writes pbi_estimate for a task with a PBI, as before", async () => {
    const { db, inserted, outputs } = fixture();

    await commitEstimate(db, { pbiId: 7, taskId: "RT-7-001", runId: 41, agent: "better-refinement" }, estimate);

    assert.deepEqual(inserted.map((entry) => entry.table), [pbiEstimate]);
    assert.deepEqual(inserted[0].values, { pbiId: 7, runId: 41, agent: "better-refinement", humanHours: "6", agentHours: "1.5", complexity: 3, confidence: "medium", basis: "one report column" });
    assert.deepEqual(outputs(), ["PBI-7 estimate"]);
  });

  it("writes task_estimate under the task when the task has no PBI", async () => {
    const { db, inserted, outputs } = fixture();

    await commitEstimate(db, { pbiId: null, taskId: "RT-001", runId: 41, agent: "better-refinement" }, estimate);

    assert.deepEqual(inserted.map((entry) => entry.table), [taskEstimate]);
    assert.deepEqual(inserted[0].values, { taskId: "RT-001", runId: 41, agent: "better-refinement", humanHours: "6", agentHours: "1.5", complexity: 3, confidence: "medium", basis: "one report column" });
    assert.deepEqual(outputs(), ["RT-001 estimate"]);
  });

  it("writes nothing when the run recorded no estimate", async () => {
    const { db, inserted } = fixture();

    await commitEstimate(db, { pbiId: null, taskId: "RT-001", runId: 41, agent: "better-refinement" }, null);

    assert.equal(inserted.length, 0);
  });
});
