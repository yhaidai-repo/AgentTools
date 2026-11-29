import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { StoredTraceEvent } from "@agenttools/usage";
import { loadTrace } from "./loadTrace";

const EVENT: StoredTraceEvent = { runId: "7", seq: 1, at: new Date(0), type: "phase", payload: {} };

describe("loadTrace", () => {
  it("gives the events the loader returned", async () => {
    const loaded = await loadTrace(async () => [EVENT], 7);

    assert.deepEqual(loaded, { status: "loaded", events: [EVENT] });
  });

  it("asks for the run it was given", async () => {
    const asked: number[] = [];

    await loadTrace(async (runId) => {
      asked.push(runId);

      return [];
    }, 44);

    assert.deepEqual(asked, [44]);
  });

  it("reports a failed load instead of rejecting, so the fold can offer a retry", async () => {
    const loaded = await loadTrace(async () => { throw new Error("network down"); }, 7);

    assert.deepEqual(loaded, { status: "failed" });
  });
});
