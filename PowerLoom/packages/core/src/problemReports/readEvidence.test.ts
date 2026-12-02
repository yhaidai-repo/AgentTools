import type { StoredTraceEvent } from "@agenttools/usage";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { ActionContext } from "../models/ActionContext";
import type { ReportedRunRow } from "../models/ReportedRunRow";
import { readRunEvidence, readTaskEvidence } from "./readEvidence";
import { loadReportedRuns, loadReportedTasks } from "./reportedRows";

const STARTED = new Date("2026-12-02T08:00:00Z");
const run: ReportedRunRow = { id: 81, stage: "report-desk", outcome: "success", error: null, startedAt: STARTED, endedAt: null, itemId: "XT-033" };
const event: StoredTraceEvent = { runId: "81", seq: 1, at: STARTED, type: "text", payload: { text: "hi" } };

// Every query answers no rows; each step's argument is kept for a test to read.
function recordingDb(steps: { name: string; value: unknown }[]) {
  const answer = (resolve: (rows: unknown[]) => void) => resolve([]);
  const step = (name: string | symbol) => (value: unknown) => (steps.push({ name: String(name), value }), query);
  const query: any = new Proxy({}, { get: (_target, name) => (name === "then" ? answer : step(name)) });

  return query;
}

function sqlOf(steps: { name: string; value: unknown }[], name: string): string[] {
  return steps.filter((step) => step.name === name).map((step) => new PgDialect().sqlToQuery(step.value as SQL).sql);
}

function contextWith(steps: { name: string; value: unknown }[], traced: string[] | null): ActionContext {
  const usage = traced && { trace: async (runId: string) => (traced.push(runId), [event]) };

  return { db: recordingDb(steps), usage: usage ?? undefined } as unknown as ActionContext;
}

describe("a problem report's evidence", () => {
  it("reads a run's trace, its tool calls and what was logged about it or its task since it started", async () => {
    const steps: { name: string; value: unknown }[] = [];
    const traced: string[] = [];

    const evidence = await readRunEvidence(contextWith(steps, traced), "work", run);
    const where = sqlOf(steps, "where");

    assert.deepEqual(traced, ["81"]);
    assert.deepEqual(evidence.trace, [event]);
    assert.equal(where.filter((condition) => condition.includes('"run_tool_call"."run_id"')).length, 2);
    assert.ok(where.some((condition) => condition.includes('"log_entry"."task_id"') && condition.includes('"log_entry"."run_id"')));
  });

  it("has no trace where traces aren't available", async () => {
    const evidence = await readRunEvidence(contextWith([], null), "work", run);

    assert.equal(evidence.trace, null);
  });

  it("reads what was logged about a task", async () => {
    const steps: { name: string; value: unknown }[] = [];

    await readTaskEvidence(contextWith(steps, null), { id: "XT-033", kind: "agent-task", title: "t", status: "done" }, STARTED);

    assert.ok(sqlOf(steps, "where").some((condition) => condition.includes('"log_entry"."task_id"')));
  });

  it("asks for the named runs and the runs of the named tasks, the named runs first, at most ten", async () => {
    const steps: { name: string; value: unknown }[] = [];

    await loadReportedRuns(contextWith(steps, null).db, "work", [81], ["XT-033"]);

    assert.match(sqlOf(steps, "where")[0], /"agent_run"\."id" in \(\$\d+\) or "agent_run"\."item_id" in \(\$\d+\)/);
    assert.match(sqlOf(steps, "orderBy")[0], /"agent_run"\."id" in \(\$\d+\) desc/);
    assert.deepEqual(steps.find((step) => step.name === "limit")?.value, 10);
  });

  it("asks nothing when the report names no run, task or task of the vault", async () => {
    const steps: { name: string; value: unknown }[] = [];
    const db = contextWith(steps, null).db;

    assert.deepEqual(await loadReportedRuns(db, "work", [], []), []);
    assert.deepEqual(await loadReportedTasks(db, "work", []), []);
    assert.deepEqual(steps, []);
  });
});
