import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { UsageQuery, UsageStore } from "@agenttools/usage";
import { wrapSessionMessage } from "@powerloom/core/src/agentRuns/sessionMessage";
import type { PowerLoomDb } from "@powerloom/db";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { ExecutionCoordinationGroup } from "@/models/ExecutionCoordinationGroup";
import { loadExecutionCoordination } from "./executionCoordination";
import type { RunView } from "./views";

// Without a database, every time: a chained stand-in for core's session query (the pattern of core's own loader tests) records what the
// execution's read asked and answers with the rows PostgreSQL would return, and the usage store records its reads. Core's tests run the query
// itself against PostgreSQL when one is configured.
const dialect = new PgDialect();

function recordingDb(rows: readonly Record<string, unknown>[]) {
  const asked = { selects: 0, where: undefined as SQL | undefined };
  const builder = {
    select: () => {
      asked.selects += 1;

      return builder;
    },
    from: () => builder,
    leftJoin: () => builder,
    where: (condition: SQL) => {
      asked.where = condition;

      return builder;
    },
    orderBy: async () => rows,
  };

  return { db: builder as unknown as PowerLoomDb, asked };
}

function recordingUsage(costs: Record<string, number> = {}) {
  const reads: UsageQuery[] = [];
  const store = {
    records: async (query: UsageQuery) => {
      reads.push(query);

      return Object.entries(costs).map(([runId, costUsd]) => ({ runId, costUsd }));
    },
  } as unknown as UsageStore;

  return { store, reads };
}

function runView(runId: number, agent: string, taskId: string): RunView {
  return { runId, parentRunId: null, askedByRunId: null, isLiveSession: false, agent, taskId, taskTitle: `Task ${taskId}`, outcome: "success", error: null, resultStatus: null, resultBody: null, resultItemsBody: null, outputs: [], estimate: null, nodeId: null, startedAt: "2026-11-20T09:00:00Z", endedAt: "2026-11-20T09:05:00Z", seconds: 300, taskUrl: `/tasks/${taskId}`, runUrl: `/runs/${runId}` };
}

// One row as the session query returns it: a worker's run under the run that asked, its result already written unless overridden.
function sessionRow(id: number, parentRunId: number, overrides: Record<string, unknown> = {}) {
  return { id, stage: "reviewer", parentRunId, continuesRunId: null, outcome: "success", error: null, input: wrapSessionMessage("coordinator", `Message ${id}`), status: "complete", body: `Answer ${id}.`, ...overrides };
}

// RUN-5 and RUN-10 worked on XT-1 (RUN-10, the newest, is the result Results shows by default), RUN-20 on XT-2, RUN-30 on XT-3.
const EARLIER = runView(5, "coordinator", "XT-1");
const LATEST = runView(10, "coordinator", "XT-1");
const BUILD = runView(20, "developer", "XT-2");
const TEST = runView(30, "tester", "XT-3");

function sessionRunsOf(groups: readonly ExecutionCoordinationGroup[]): [RunView, number[]][] {
  return groups.map((group) => [group.caller, group.agentSessions.map((session) => session.runId)]);
}

describe("an execution's coordination read: one session query and one cost read for all of its runs", () => {
  it("asks once for every run, the earlier run of a task and a run that asked nobody included, each run once", async () => {
    const { db, asked } = recordingDb([sessionRow(6, 5), sessionRow(11, 10), sessionRow(21, 20)]);
    const usage = recordingUsage({ "6": 0.01 });
    const groups = await loadExecutionCoordination(db, usage.store, [EARLIER, LATEST, BUILD, LATEST, TEST]);
    const where = dialect.sqlToQuery(asked.where!);

    assert.equal(asked.selects, 1);
    assert.deepEqual([where.sql, where.params], ['"agent_run"."parent_run_id" in ($1, $2, $3, $4)', [5, 10, 20, 30]]);
    assert.equal(usage.reads.length, 1);
    assert.deepEqual(usage.reads[0].runIds, ["6", "11", "21"]);
    assert.deepEqual(sessionRunsOf(groups), [[EARLIER, [6]], [LATEST, [11]], [BUILD, [21]]]);
  });

  it("groups each session under the run that asked it, in the runs' order, with no group for a run that asked nobody or one the execution doesn't have", async () => {
    // Parallel runs: RUN-20 asked first (21), then RUN-10 (25, and 26 continuing it); RUN-99 is no run of this execution.
    const rows = [sessionRow(21, 20, { stage: "tester" }), sessionRow(25, 10), sessionRow(26, 10, { continuesRunId: 25 }), sessionRow(98, 99)];
    const groups = await loadExecutionCoordination(recordingDb(rows).db, recordingUsage().store, [EARLIER, LATEST, BUILD, TEST]);

    assert.deepEqual(sessionRunsOf(groups), [[LATEST, [25, 26]], [BUILD, [21]]]);
  });

  it("asks nothing for an execution without runs, and reads no costs when none of its runs asked anybody", async () => {
    const noRuns = recordingDb([sessionRow(6, 5)]);
    const nobodyAsked = recordingDb([]);
    const usage = recordingUsage({ "6": 0.01 });

    assert.deepEqual(await loadExecutionCoordination(noRuns.db, usage.store, []), []);
    assert.deepEqual(await loadExecutionCoordination(nobodyAsked.db, usage.store, [EARLIER, TEST]), []);
    assert.deepEqual([noRuns.asked.selects, nobodyAsked.asked.selects, usage.reads.length], [0, 1, 0]);
  });

  it("keeps a follow-up with its own run and conversation, also one continuing another run's session or a missing one, without reading more", async () => {
    // RUN-10 asked a reviewer (11) and sent it a next message (13); RUN-20 asked a reviewer of its own (21, then 23), sent a message continuing
    // RUN-10's session (24) and one continuing a session that is gone (25).
    const rows = [sessionRow(11, 10), sessionRow(13, 10, { continuesRunId: 11 }), sessionRow(21, 20), sessionRow(23, 20, { continuesRunId: 21 }), sessionRow(24, 20, { continuesRunId: 11 }), sessionRow(25, 20, { continuesRunId: 99 })];
    const { db, asked } = recordingDb(rows);
    const usage = recordingUsage();
    const groups = await loadExecutionCoordination(db, usage.store, [LATEST, BUILD]);

    assert.deepEqual([asked.selects, usage.reads.length], [1, 1]);
    assert.deepEqual(groups.map((group) => group.agentSessions.map((session) => [session.runId, session.threadRootRunId])), [
      [[11, 11], [13, 11]],
      [[21, 21], [23, 21], [24, 24], [25, 25]],
    ]);
  });
});
