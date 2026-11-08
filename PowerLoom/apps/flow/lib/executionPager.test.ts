import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ExecutionEntry } from "@/models/ExecutionEntry";
import { newerExecutionId, olderExecutionId, pagerPosition, shownExecutionId } from "./executionPager";

function entry(id: string): ExecutionEntry {
  return { id, status: "done", startedAt: "2026-11-08T10:00:00.000Z" };
}

// Newest first, as the query lists them.
const entries = [entry("FX-12"), entry("FX-11"), entry("FX-10")];

describe("shownExecutionId", () => {
  it("opens on the newest execution", () => {
    assert.equal(shownExecutionId(entries, undefined), "FX-12");
  });

  it("keeps the one chosen with the pager while it is still listed, else falls back to the newest", () => {
    assert.equal(shownExecutionId(entries, "FX-10"), "FX-10");
    assert.equal(shownExecutionId(entries, "FX-3"), "FX-12");
  });

  it("is null for a flow without executions", () => {
    assert.equal(shownExecutionId([], undefined), null);
  });
});

describe("pagerPosition", () => {
  it("counts from the newest: the newest is 1 of n", () => {
    assert.deepEqual(pagerPosition(entries, "FX-12"), { index: 0, total: 3 });
    assert.deepEqual(pagerPosition(entries, "FX-11"), { index: 1, total: 3 });
    assert.deepEqual(pagerPosition(entries, "FX-10"), { index: 2, total: 3 });
  });

  it("stands on the newest for an execution no longer listed", () => {
    assert.deepEqual(pagerPosition(entries, "FX-3"), { index: 0, total: 3 });
  });
});

describe("olderExecutionId and newerExecutionId", () => {
  it("step one execution older (‹) or newer (›)", () => {
    assert.equal(olderExecutionId(entries, "FX-12"), "FX-11");
    assert.equal(newerExecutionId(entries, "FX-10"), "FX-11");
  });

  it("stop at the bounds: nothing older than the oldest, nothing newer than the newest", () => {
    assert.equal(olderExecutionId(entries, "FX-10"), null);
    assert.equal(newerExecutionId(entries, "FX-12"), null);
  });

  it("go nowhere from an execution that is not listed, or with a single execution", () => {
    assert.equal(olderExecutionId(entries, "FX-3"), null);
    assert.equal(newerExecutionId(entries, "FX-3"), null);
    assert.equal(olderExecutionId([entry("FX-1")], "FX-1"), null);
    assert.equal(newerExecutionId([entry("FX-1")], "FX-1"), null);
  });
});
