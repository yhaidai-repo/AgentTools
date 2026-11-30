import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { StoredTraceEvent } from "@agenttools/usage";
import { foldLabel, groupPhases } from "./traceLooks";

function event(seq: number, type: string): StoredTraceEvent {
  return { runId: "7", seq, at: new Date(seq * 1000), type, payload: {} };
}

describe("groupPhases", () => {
  it("folds progress events of different kinds between two other events into one line", () => {
    const lines = groupPhases([event(1, "tool_call"), event(2, "session_progress"), event(3, "tool_progress"), event(4, "phase"), event(5, "text")]);

    assert.deepEqual(lines.map((line) => line.kind), ["event", "phases", "event"]);
    assert.equal(lines[1].kind === "phases" && lines[1].events.length, 3);
  });
});

describe("foldLabel", () => {
  it("names the kind while the events are of one, and counts a single one in the singular", () => {
    assert.equal(foldLabel([event(1, "session_progress"), event(2, "session_progress")]), "2 session progress events");
    assert.equal(foldLabel([event(1, "session_progress")]), "1 session progress event");
  });

  it("calls a mix status events", () => {
    assert.equal(foldLabel([event(1, "phase"), event(2, "tool_progress")]), "2 status events");
  });
});
