import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { coordinationRecordOf, runCoordinationRecordOf, taskCoordinationRecordOf } from "./coordinationRecord";
import { readExecutionCoordinationRecords } from "./executionCoordinationRecords";

// As the backend stores it (CoordinationData), the revision included.
const PLAN = { runId: 12, updatedAt: "2026-11-26T09:00:00.1234567Z", items: [{ item: "Check the archive rule", state: "done" }] };
const EARLIER = { what: "The planner plans first.", why: "The cut-off is unclear.", assumption: false, runId: 11, at: "2026-11-26T08:00:00Z" };
const LATER = { what: "Thirty days.", why: "Nobody to ask.", assumption: true, runId: 12, at: "2026-11-26T09:00:00Z" };
const STORED = { revision: 3, plan: PLAN, decisions: [EARLIER, LATER] };
const RECORD = { plan: PLAN, decisions: [EARLIER, LATER] };

describe("a task's coordination record", () => {
  it("reads the checklist and the decisions the backend stored", () => {
    assert.deepEqual(taskCoordinationRecordOf({ dependsOn: [], coordination: STORED }), RECORD);
    assert.deepEqual(coordinationRecordOf({ revision: 1, plan: null, decisions: [EARLIER] }), { plan: null, decisions: [EARLIER] });
  });

  it("is none for a task without one, an empty one or another shape", () => {
    const empty = { revision: 2, plan: { ...PLAN, items: [] }, decisions: [] };

    assert.deepEqual(
      [taskCoordinationRecordOf(null), taskCoordinationRecordOf({}), coordinationRecordOf(empty), coordinationRecordOf({ decisions: "none" }), coordinationRecordOf({ ...STORED, plan: { ...PLAN, items: [{ item: "x", state: "later" }] } })],
      [null, null, null, null, null],
    );
  });

  it("gives a run its own decisions, and the checklist only when the run saved the latest one", () => {
    const data = { coordination: STORED };

    assert.deepEqual(runCoordinationRecordOf(data, 11), { plan: null, decisions: [EARLIER] });
    assert.deepEqual(runCoordinationRecordOf(data, 12), { plan: PLAN, decisions: [LATER] });
    assert.equal(runCoordinationRecordOf(data, 13), null);
  });
});

describe("readExecutionCoordinationRecords", () => {
  function recordingDb(rows: unknown[]) {
    const asked: { fields: Record<string, SQL>; condition: SQL }[] = [];
    const db = {
      select: (fields: Record<string, SQL>) => ({
        from: () => ({
          where: (condition: SQL) => {
            asked.push({ fields, condition });

            return { orderBy: async () => rows };
          },
        }),
      }),
    };

    return { db: db as unknown as PowerLoomDb, asked };
  }

  it("asks in one query for the records alone of the execution's tasks that keep one, deleted tasks left out", async () => {
    const { db, asked } = recordingDb([]);

    await readExecutionCoordinationRecords(db, "FX-1");

    const dialect = new PgDialect();
    const condition = dialect.sqlToQuery(asked[0].condition);

    assert.equal(asked.length, 1);
    assert.deepEqual(Object.keys(asked[0].fields), ["taskId", "taskTitle", "coordination"]);
    assert.match(dialect.sqlToQuery(asked[0].fields.coordination).sql, /"data"->'coordination'$/);
    assert.match(condition.sql, /"flow_execution_id" in .*"kind" <> .*"status" <> .*->'coordination' is not null/s);
    assert.deepEqual(["FX-1", "finding", "deleted"].filter((value) => !condition.params.includes(value)), []);
  });

  it("lists each task with its record, leaving out one that holds nothing", async () => {
    const rows = [
      { taskId: "XT-1", taskTitle: "Coordinate", coordination: STORED },
      { taskId: "XT-2", taskTitle: "Cleared", coordination: { revision: 2, plan: { ...PLAN, items: [] }, decisions: [] } },
    ];

    assert.deepEqual(await readExecutionCoordinationRecords(recordingDb(rows).db, "FX-1"), [{ taskId: "XT-1", taskTitle: "Coordinate", record: RECORD }]);
  });
});
