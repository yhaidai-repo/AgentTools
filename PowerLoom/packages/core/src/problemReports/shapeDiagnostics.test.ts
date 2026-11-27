import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FailureReportRow } from "../models/FailureReportRow";
import type { FoundDiagnostics } from "../models/FoundDiagnostics";
import type { LogEntryRow } from "../models/LogEntryRow";
import type { ReportedRunRow } from "../models/ReportedRunRow";
import type { SystemStatus } from "../models/SystemStatus";
import { textCleaner } from "./cleanText";
import { REPORT_LIMITS } from "./problemReportLimits";
import { shapeDiagnostics } from "./shapeDiagnostics";

const AT = new Date("2026-11-27T10:00:00Z");
const clean = textCleaner([{ hostRoot: "D:/Notes", mount: "/vaults" }]);
const nothingNamed = { runIds: [], failureReportIds: [], taskIds: [] };

const status = {
  database: { state: "ok", detail: "Postgres Password=abc" },
  runner: { state: "warning", reachable: false, runningTask: null, url: "http://runner:3000", detail: "no answer from D:/Notes/x" },
  attention: Array.from({ length: 25 }, (_, index) => ({ component: "sync", severity: "warning", message: `problem ${index}` })),
} as unknown as SystemStatus;

function errorRow(id: number, message: string): LogEntryRow {
  return { id, service: "mcp", level: "error", message, fingerprint: `f${id}`, count: 1, firstAt: AT, lastAt: AT, runId: 7, taskId: null, pbiId: null, vault: "work" };
}

function runRow(id: number, error: string | null): ReportedRunRow {
  return { id, stage: "refinement", outcome: "failed", error, startedAt: AT, endedAt: null };
}

function failureRow(id: number, saw: string): FailureReportRow {
  return { id, vault: "work", origin: "chat", agentId: "chat", actor: "chat:x", runId: null, taskId: null, pbiId: null, kind: "tool_error", tool: "pbi_read", target: "D:/Notes/work", saw, workaround: "stopped", instead: null, impact: "blocked", createdAt: AT };
}

function found(over: Partial<FoundDiagnostics> = {}): FoundDiagnostics {
  return { status: { ok: true, value: status }, errors: [], runs: [], failureReports: [], ...over };
}

describe("a problem report's diagnostics", () => {
  it("sum up the status without the runner's address, redacted and capped", () => {
    const { status: summary } = shapeDiagnostics(found(), nothingNamed, clean, AT);

    assert.ok("database" in summary);
    assert.equal(summary.database.detail, "Postgres Password=***");
    assert.deepEqual(summary.runner, { state: "warning", reachable: false, runningTask: null, detail: "no answer from <vaults>/x" });
    assert.equal(summary.attention.length, 20);
  });

  it("say why the status is missing", () => {
    const diagnostics = shapeDiagnostics(found({ status: { ok: false, error: "no answer at D:/Notes" } }), nothingNamed, clean, AT);

    assert.deepEqual(diagnostics.status, { unavailable: "no answer at <vaults>" });
  });

  it("carry errors, runs and failure reports redacted, each text cut", () => {
    const diagnostics = shapeDiagnostics(found({
      errors: [errorRow(1, `D:/Notes failed ${"x".repeat(2000)}`)],
      runs: [runRow(9, `pwd=secret ${"y".repeat(2000)}`), runRow(10, null)],
      failureReports: [failureRow(3, "Bearer abcdefghijklmnop")],
    }), nothingNamed, clean, AT);

    assert.equal(diagnostics.errors[0].message.length, 1000);
    assert.ok(diagnostics.errors[0].message.startsWith("<vaults> failed x"));
    assert.equal(diagnostics.errors[0].run, "RUN-7");
    assert.equal(diagnostics.runs[0].id, "RUN-9");
    assert.equal(diagnostics.runs[0].error?.length, 500);
    assert.ok(diagnostics.runs[0].error?.startsWith("pwd=*** y"));
    assert.equal(diagnostics.runs[1].error, null);
    assert.equal(diagnostics.failureReports[0].id, "FR-3");
    assert.equal(diagnostics.failureReports[0].saw, "Bearer ***");
    assert.equal(diagnostics.failureReports[0].target, "<vaults>/work");
  });

  it("keep at most 30 errors, 10 runs and 20 failure reports", () => {
    const many = <T>(row: (id: number) => T) => Array.from({ length: 40 }, (_, index) => row(index + 1));
    const diagnostics = shapeDiagnostics(found({ errors: many((id) => errorRow(id, "e")), runs: many((id) => runRow(id, null)), failureReports: many((id) => failureRow(id, "s")) }), nothingNamed, clean, AT);

    assert.deepEqual([diagnostics.errors.length, diagnostics.runs.length, diagnostics.failureReports.length], [30, 10, 20]);
    assert.equal(diagnostics.omittedForSize, undefined);
  });

  it("name the asked-for runs and failure reports the vault doesn't have", () => {
    const diagnostics = shapeDiagnostics(found({ runs: [runRow(9, null)] }), { runIds: [9, 11], failureReportIds: [4], taskIds: ["AT-1-001"] }, clean, AT);

    assert.deepEqual(diagnostics.notFound, ["RUN-11", "FR-4"]);
    assert.deepEqual(diagnostics.taskIds, ["AT-1-001"]);
    assert.equal(diagnostics.collectedAt, "2026-11-27T10:00:00.000Z");
  });

  it("stay within 64 KB of JSON, dropping the oldest errors first and saying how many", () => {
    const errors = Array.from({ length: 30 }, (_, index) => errorRow(index + 1, `${index} ${"€".repeat(1000)}`));
    const diagnostics = shapeDiagnostics(found({ errors, runs: [runRow(9, null)] }), nothingNamed, clean, AT);

    assert.ok(Buffer.byteLength(JSON.stringify(diagnostics)) <= REPORT_LIMITS.diagnosticsBytes);
    assert.equal(diagnostics.omittedForSize, 30 - diagnostics.errors.length);
    assert.ok(diagnostics.errors[0].message.startsWith("0 "));
    assert.equal(diagnostics.runs.length, 1);
  });

  it("hold nothing PowerLoom can't store: no NUL and no half of a surrogate pair", () => {
    const cutInside = `${"x".repeat(499)}\u{1F600}`;
    const diagnostics = shapeDiagnostics(found({ runs: [runRow(1, cutInside), runRow(2, "a\0b\uDC00")] }), nothingNamed, clean, AT);

    assert.equal(diagnostics.runs[0].error, `${"x".repeat(499)}\uFFFD`);
    assert.equal(diagnostics.runs[1].error, "ab\uFFFD");
  });
});
