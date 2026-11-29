import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { StoredTraceEvent } from "@agenttools/usage";
import { runSessionsOf } from "./runSessions";
import { labelSessionModels } from "./sessionModelLabels";

function progress(sessionId: string, seq: number, model: string | null): StoredTraceEvent {
  return { runId: "7", seq, at: new Date(seq * 1000), type: "session_progress", payload: { sessionId, totalTokens: 1, toolUses: 0, durationMs: 1, model } };
}

describe("labelSessionModels", () => {
  it("names a session's model as the catalog labels it, and an unlisted one by its recorded id", () => {
    const trace = runSessionsOf([progress("a", 1, "claude-sonnet-5-5"), progress("b", 2, "a-model-the-catalog-lacks"), progress("c", 3, null)], false);

    const labelled = labelSessionModels(trace);

    assert.deepEqual(labelled.sessions.map((session) => [session.id, session.model, session.modelLabel]), [
      ["main", null, null],
      ["a", "claude-sonnet-5-5", "Claude Sonnet 5.5"],
      ["b", "a-model-the-catalog-lacks", "a-model-the-catalog-lacks"],
      ["c", null, null],
    ]);
    assert.equal(labelled.events, trace.events);
  });
});
