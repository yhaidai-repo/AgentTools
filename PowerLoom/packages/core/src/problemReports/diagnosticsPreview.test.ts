import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DiagnosticRun } from "../models/DiagnosticRun";
import type { ProblemDiagnostics } from "../models/ProblemDiagnostics";
import { diagnosticsPreview } from "./diagnosticsPreview";

const AT = new Date("2026-12-02T08:00:00Z");

const run: DiagnosticRun = {
  id: "RUN-81",
  stage: "report-desk",
  outcome: "failed",
  error: "boom",
  startedAt: AT,
  endedAt: AT,
  taskId: "XT-033",
  trace: { total: 900, events: [{ seq: 1, at: AT, type: "text", name: "text", text: "hi" }], leftOut: ["899 events (seq 2-900) for size"] },
  toolCalls: { total: 3, failed: 1, perTool: [{ tool: "read_doc", calls: 3, failed: 1 }], calls: [{ at: AT, tool: "read_doc", outcome: "error", durationMs: 4, error: "x" }], leftOut: 2 },
  logs: [],
};

const diagnostics = { collectedAt: AT.toISOString(), runs: [run], tasks: [], errors: [], notFound: [] } as unknown as ProblemDiagnostics;

describe("the diagnostics a chat is shown", () => {
  it("count each run's trace events and tool calls instead of listing them, and keep the rest", () => {
    const [shown] = (diagnosticsPreview(diagnostics) as { runs: Record<string, unknown>[] }).runs;

    assert.deepEqual(shown.trace, { total: 900, sent: 1, leftOut: ["899 events (seq 2-900) for size"] });
    assert.deepEqual(shown.toolCalls, { total: 3, failed: 1, perTool: [{ tool: "read_doc", calls: 3, failed: 1 }], leftOut: 2, sent: 1 });
    assert.equal(shown.error, "boom");
    assert.equal(diagnostics.runs[0].trace?.events.length, 1);
  });
});
