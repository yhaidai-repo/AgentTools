import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RunScope } from "@/models/RunScope";
import { runsPeriodOf } from "./runsPeriod";

const FLOW: RunScope = { kind: "flow", id: "FL-1", label: "Plan" };
const EXECUTION: RunScope = { kind: "execution", id: "FX-1", label: "FX-1", startedAt: new Date("2026-01-01T00:00:00Z") };

describe("runsPeriodOf", () => {
  it("is this week for all flow runs", () => {
    assert.equal(runsPeriodOf(undefined, null), "week");
  });

  it("is the widest period for a flow, so its runs do not vanish with the week", () => {
    assert.equal(runsPeriodOf(undefined, FLOW), "30d");
  });

  it("takes the period the address asks for, and falls back to this week for one that does not exist", () => {
    assert.equal(runsPeriodOf("today", FLOW), "today");
    assert.equal(runsPeriodOf("1h", null), "1h");
    assert.equal(runsPeriodOf("yesterday", FLOW), "week");
  });

  it("has none for an execution, which lists from its own start", () => {
    assert.equal(runsPeriodOf(undefined, EXECUTION), "");
    assert.equal(runsPeriodOf("today", EXECUTION), "");
  });
});
