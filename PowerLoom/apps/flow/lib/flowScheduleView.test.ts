import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { TaskSchedule } from "@powerloom/core/src/models/TaskSchedule";
import { flowScheduleViewOf, startedExecutionOf } from "./flowScheduleView";

function schedule(overrides: Partial<TaskSchedule> = {}): TaskSchedule {
  return {
    id: 7,
    name: "Nightly report",
    agentId: "*",
    vault: "v",
    cron: "0 7 * * 1",
    enabled: true,
    params: { description: "Check the retries", acceptanceCriteria: "Lists every retry", pbiId: null, repos: ["Api"] },
    taskType: "research",
    flowId: "FL-001",
    lastRunAt: new Date("2026-11-06T07:00:00Z"),
    lastResult: "FX-004 started",
    createdAt: new Date("2026-11-01T00:00:00Z"),
    updatedAt: new Date("2026-11-01T00:00:00Z"),
    ...overrides,
  };
}

describe("flowScheduleViewOf", () => {
  it("reads the task a tick creates from the params and keeps the PBI and repos", () => {
    const view = flowScheduleViewOf(schedule({ params: { description: "Check", acceptanceCriteria: "Done", pbiId: 70511, repos: [] } }));

    assert.deepEqual(view, { id: 7, name: "Nightly report", cron: "0 7 * * 1", enabled: true, description: "Check", acceptanceCriteria: "Done", pbi: "70511", repos: [], lastRunAt: "2026-11-06T07:00:00.000Z", lastResult: "FX-004 started" });
  });

  it("has no PBI when the params name none, and empty text for a missing field", () => {
    const view = flowScheduleViewOf(schedule({ params: {}, lastRunAt: null, lastResult: null }));

    assert.deepEqual([view.pbi, view.repos, view.description, view.acceptanceCriteria, view.lastRunAt, view.lastResult], [null, [], "", "", null, null]);
  });
});

describe("startedExecutionOf", () => {
  it("gives the execution a tick started", () => {
    assert.equal(startedExecutionOf("FX-004 started"), "FX-004");
  });

  it("gives none for a skipped or refused tick", () => {
    assert.equal(startedExecutionOf("FX-004 still runs; no new execution"), null);
    assert.equal(startedExecutionOf("no execution: Flow FL-001 isn't in vault v."), null);
  });
});
