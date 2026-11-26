import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { cancelFlowWorkerCommand } from "./commands/cancelFlowWorkerCommand";
import { runCommand } from "./commands/runCommand";
import { isExecutionSessionRun, readFlowWorkerTasks } from "./flowWorkerReads";
import type { CommandContext } from "./models/CommandContext";
import type { FlowDefinition } from "./models/FlowDefinition";
import type { PowerLoomPort } from "./models/PowerLoomPort";

// Without a database: a chained stand-in records what each read asked and answers with the rows PostgreSQL would return.
const dialect = new PgDialect();

const definition: FlowDefinition = {
  kind: "orchestrated",
  nodes: [
    { id: "coordinate", type: "agent", agent: "coordinator", kind: "coordination", title: "Coordinate", position: { x: 0, y: 0 }, entry: true },
    { id: "build", type: "agent", agent: "builder", kind: "implement", title: "Build", position: { x: 1, y: 0 } },
  ],
  edges: [{ id: "e1", from: "coordinate", to: "build", kind: "optional", mode: "task" }],
};

const SNAPSHOT = [{ flowId: "FL-1", flowVersion: 1, definition }];

function recordingDb(...answers: unknown[][]) {
  const asked: SQL[] = [];
  const builder = {
    select: () => builder,
    from: () => builder,
    innerJoin: () => builder,
    where: (condition: SQL) => {
      asked.push(condition);

      const rows = Promise.resolve(answers.shift() ?? []);

      return Object.assign(rows, { orderBy: () => rows });
    },
  };

  return { db: builder as unknown as PowerLoomDb, asked };
}

function contextOf(db: PowerLoomDb) {
  const stops: string[] = [];
  const powerloom = {
    stopSessionRun: async (runId: number) => { stops.push(`session ${runId}`); return { ok: true, value: runId }; },
    stopTask: async (itemId: string) => { stops.push(`task ${itemId}`); return { ok: true, value: itemId }; },
  } as unknown as PowerLoomPort;

  return { context: { db, powerloom } as CommandContext, stops };
}

function queryOf(condition: SQL) {
  return dialect.sqlToQuery(condition);
}

describe("readFlowWorkerTasks", () => {
  it("reads nothing for a flow without workers", async () => {
    const { db, asked } = recordingDb();

    assert.deepEqual(await readFlowWorkerTasks(db, "FX-1", []), []);
    assert.equal(asked.length, 0);
  });

  it("asks for the execution's agent tasks of the worker nodes alone, without findings, results and deleted ones", async () => {
    const { db, asked } = recordingDb([]);

    await readFlowWorkerTasks(db, "FX-1", ["build"]);

    const { sql, params } = queryOf(asked[0]);

    assert.match(sql, /"flow_execution_id" in .*"assignee" like .*"kind" not in .*"status" <> .*->>'flowNodeId' in/s);
    assert.deepEqual(["FX-1", "finding", "agent:%", "research-result", "deleted", "build"].filter((value) => !params.includes(value)), []);
  });
});

describe("isExecutionSessionRun", () => {
  it("holds only for a run whose asking run works on a task of the execution", async () => {
    const own = recordingDb([{ id: 12 }]);
    const other = recordingDb([]);

    assert.equal(await isExecutionSessionRun(own.db, "FX-1", 12), true);
    assert.equal(await isExecutionSessionRun(other.db, "FX-1", 13), false);
    assert.deepEqual(queryOf(own.asked[0]).params, [12, "FX-1"]);
  });
});

describe("cancelFlowWorkerCommand", () => {
  it("stops an agent session's worker run of the execution, and no task", async () => {
    const { context, stops } = contextOf(recordingDb([{ id: 12 }]).db);
    const outcome = await runCommand(cancelFlowWorkerCommand, context, { executionId: "FX-1", worker: { kind: "session", runId: 12 } });

    assert.deepEqual(outcome, { ok: true, value: { kind: "session", runId: 12 } });
    assert.deepEqual(stops, ["session 12"]);
  });

  it("refuses a run or a task that is no worker of the execution, and stops nothing", async () => {
    const run = contextOf(recordingDb([]).db);
    const task = contextOf(recordingDb(SNAPSHOT, []).db);
    const refusedRun = await runCommand(cancelFlowWorkerCommand, run.context, { executionId: "FX-1", worker: { kind: "session", runId: 99 } });
    const refusedTask = await runCommand(cancelFlowWorkerCommand, task.context, { executionId: "FX-1", worker: { kind: "task", taskId: "CT-1" } });

    assert.deepEqual(refusedRun, { ok: false, error: "RUN-99 isn't a worker of FX-1." });
    assert.deepEqual(refusedTask, { ok: false, error: "CT-1 isn't a worker of FX-1." });
    assert.deepEqual([...run.stops, ...task.stops], []);
  });
});
