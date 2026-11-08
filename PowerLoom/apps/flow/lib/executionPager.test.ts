import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ExecutionEntry } from "@/models/ExecutionEntry";
import { neighbourTitle, newerExecution, olderExecution, shownExecutionId } from "./executionPager";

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

describe("olderExecution and newerExecution", () => {
  it("name the neighbour the footer steps to: the ‹ button (newer) up the list, the › button (older) down it", () => {
    assert.equal(olderExecution(entries, "FX-12")?.id, "FX-11");
    assert.equal(olderExecution(entries, "FX-11")?.id, "FX-10");
    assert.equal(newerExecution(entries, "FX-10")?.id, "FX-11");
    assert.equal(newerExecution(entries, "FX-11")?.id, "FX-12");
  });

  it("carry the neighbour's start time for the footer's date", () => {
    assert.equal(olderExecution(entries, "FX-12")?.startedAt, "2026-11-08T10:00:00.000Z");
  });

  it("tell the neighbour's id and start in the button's tooltip, and nothing at an end", () => {
    const title = neighbourTitle(olderExecution(entries, "FX-12"));

    assert.ok(title?.startsWith("FX-11 · "));
    assert.ok(title?.includes("2026"));
    assert.equal(neighbourTitle(null), undefined);
  });

  it("stop at the bounds, which the footer shows dimmed: nothing older than the oldest, nothing newer than the newest", () => {
    assert.equal(olderExecution(entries, "FX-10"), null);
    assert.equal(newerExecution(entries, "FX-12"), null);
  });

  it("go nowhere from an execution that is not listed, or with a single execution", () => {
    assert.equal(olderExecution(entries, "FX-3"), null);
    assert.equal(newerExecution(entries, "FX-3"), null);
    assert.equal(olderExecution([entry("FX-1")], "FX-1"), null);
    assert.equal(newerExecution([entry("FX-1")], "FX-1"), null);
  });
});
