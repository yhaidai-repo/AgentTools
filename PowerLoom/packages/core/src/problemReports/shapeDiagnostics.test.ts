import type { StoredTraceEvent } from "@agenttools/usage";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FailureReportRow } from "../models/FailureReportRow";
import type { FoundDiagnostics } from "../models/FoundDiagnostics";
import type { FoundRun } from "../models/FoundRun";
import type { LogEntryRow } from "../models/LogEntryRow";
import type { ReportedRunRow } from "../models/ReportedRunRow";
import type { SystemStatus } from "../models/SystemStatus";
import { textCleaner } from "./cleanText";
import { DIAGNOSTIC_LIMITS, REPORT_LIMITS } from "./problemReportLimits";
import { shapeDiagnostics } from "./shapeDiagnostics";

const AT = new Date("2026-11-27T10:00:00Z");
const DAY_BEFORE = new Date("2026-11-26T10:00:00Z");
const clean = textCleaner([{ hostRoot: "D:/Notes", mount: "/vaults" }]);
const nothingNamed = { runIds: [], failureReportIds: [], taskIds: [] };

const status = {
  database: { state: "ok", detail: "Postgres Password=abc" },
  runner: { state: "warning", reachable: false, runningTask: null, url: "http://runner:3000", detail: "no answer from D:/Notes/x" },
  attention: Array.from({ length: 25 }, (_, index) => ({ component: "sync", severity: "warning", message: `problem ${index}` })),
} as unknown as SystemStatus;

function errorRow(id: number, message: string, over: Partial<LogEntryRow> = {}): LogEntryRow {
  return { id, service: "mcp", level: "error", message, fingerprint: `f${id}`, count: 1, firstAt: AT, lastAt: AT, runId: 7, taskId: null, pbiId: null, vault: "work", ...over };
}

function runRow(id: number, error: string | null): ReportedRunRow {
  return { id, stage: "refinement", outcome: "failed", error, startedAt: AT, endedAt: null, itemId: null };
}

function foundRun(id: number, error: string | null, over: Partial<FoundRun> = {}): FoundRun {
  return { run: runRow(id, error), trace: [], toolCounts: [], toolCalls: [], logs: [], ...over };
}

function traceEvent(seq: number, type: string, payload: Record<string, unknown>): StoredTraceEvent {
  return { runId: "9", seq, at: AT, type, payload };
}

function longTrace(events: number): StoredTraceEvent[] {
  return Array.from({ length: events }, (_, index) => traceEvent(index + 1, "text", { text: `${index + 1} ${"t".repeat(1000)}` }));
}

function failureRow(id: number, saw: string): FailureReportRow {
  return { id, vault: "work", origin: "chat", agentId: "chat", actor: "chat:x", runId: null, taskId: null, pbiId: null, kind: "tool_error", tool: "pbi_read", target: "D:/Notes/work", saw, workaround: "stopped", instead: null, impact: "blocked", createdAt: AT };
}

function found(over: Partial<FoundDiagnostics> = {}): FoundDiagnostics {
  return { status: { ok: true, value: status }, errors: [], window: { from: DAY_BEFORE, to: AT }, runs: [], tasks: [], failureReports: [], ...over };
}

function bytesOf(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value));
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
      runs: [foundRun(9, `pwd=secret ${"y".repeat(2000)}`), foundRun(10, null)],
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
    assert.deepEqual(diagnostics.errorWindow, { from: "2026-11-26T10:00:00.000Z", to: "2026-11-27T10:00:00.000Z" });
  });

  it("carry each run's trace, tool calls and logs, redacted, without its bookkeeping events", () => {
    const run = foundRun(9, null, {
      trace: [
        traceEvent(1, "tool_call", { name: "read_doc", input: { path: "D:/Notes/a.md", auth: "Password=abc" } }),
        traceEvent(2, "usage", { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 }),
        traceEvent(3, "tool_result", { output: `found ${"r".repeat(3000)}` }),
        traceEvent(4, "error", { message: "Bearer abcdefghijklmnop" }),
      ],
      toolCounts: [{ tool: "read_doc", calls: 3, failed: 1, lastFailedAt: AT }],
      toolCalls: [{ at: AT, runId: 9, agentId: "refinement", tool: "read_doc", ok: false, durationMs: 12, error: "Bearer abcdefghijklmnop" }, { at: AT, runId: 9, agentId: "refinement", tool: "read_doc", ok: true, durationMs: 5, error: null }],
      logs: [errorRow(2, "run 9 failed in D:/Notes/x", { runId: 9 })],
    });

    const [entry] = shapeDiagnostics(found({ runs: [run] }), nothingNamed, clean, AT).runs;

    assert.equal(entry.trace?.total, 4);
    assert.deepEqual(entry.trace?.events.map((event) => [event.seq, event.type, event.name]), [[1, "tool_call", "read_doc"], [3, "tool_result", "tool_result"], [4, "error", "error"]]);
    assert.equal(entry.trace?.events[0].text, '{"path":"<vaults>/a.md","auth":"Password=***"}');
    assert.equal(entry.trace?.events[1].text.length, DIAGNOSTIC_LIMITS.traceEventChars);
    assert.equal(entry.trace?.events[2].text, "Bearer ***");
    assert.deepEqual(entry.trace?.leftOut, ["1 usage, rate-limit and progress events"]);
    assert.deepEqual(entry.toolCalls, {
      total: 3,
      failed: 1,
      perTool: [{ tool: "read_doc", calls: 3, failed: 1 }],
      calls: [{ at: AT, tool: "read_doc", outcome: "error", durationMs: 12, error: "Bearer ***" }, { at: AT, tool: "read_doc", outcome: "ok", durationMs: 5, error: null }],
      leftOut: 1,
    });
    assert.equal(entry.logs[0].message, "run 9 failed in <vaults>/x");
  });

  it("say a run's trace is unavailable rather than empty", () => {
    const [entry] = shapeDiagnostics(found({ runs: [foundRun(9, null, { trace: null })] }), nothingNamed, clean, AT).runs;

    assert.equal(entry.trace, null);
  });

  it("fit a long trace into its run's room, keeping its start and its end, and say which events were left out", () => {
    const [entry] = shapeDiagnostics(found({ runs: [foundRun(9, null, { trace: longTrace(2000) })] }), nothingNamed, clean, AT).runs;
    const events = entry.trace!.events;
    const leftOut = Number(/^(\d+) events \(seq \d+-\d+\) for size$/.exec(entry.trace!.leftOut[0])?.[1]);

    assert.ok(bytesOf(entry) <= DIAGNOSTIC_LIMITS.runBytes + 512, `${bytesOf(entry)} bytes`);
    assert.equal(events[0].seq, 1);
    assert.equal(events.at(-1)!.seq, 2000);
    assert.equal(events.length + leftOut, 2000);
    assert.ok(events.filter((event) => event.seq > 1000).length > events.filter((event) => event.seq <= 1000).length);
  });

  it("share the room among ten runs", () => {
    const runs = Array.from({ length: 10 }, (_, index) => foundRun(index + 1, null, { trace: longTrace(500) }));

    const diagnostics = shapeDiagnostics(found({ runs }), nothingNamed, clean, AT);

    assert.equal(diagnostics.runs.length, 10);
    assert.ok(bytesOf(diagnostics.runs) <= DIAGNOSTIC_LIMITS.runsBytes + 10 * 512, `${bytesOf(diagnostics.runs)} bytes`);
    assert.ok(diagnostics.runs.every((run) => run.trace!.events.length > 0));
  });

  it("keep what is logged about the reported runs and tasks out of the other errors, and merge repeats that differ in ids", () => {
    const sync = (id: number, template: string, hour: number) => errorRow(id, `${template} Envelope #08df${id}f-0122-d23d-5e3c-ad60220${id}0000 failed: 401`, { runId: null, firstAt: new Date(AT.getTime() - hour * 3_600_000), lastAt: new Date(AT.getTime() - hour * 3_600_000) });
    const repeats = Array.from({ length: 20 }, (_, index) => sync(index + 10, index % 2 === 0 ? "Wolverine moved" : "Failed to process", Math.floor(index / 2)));
    const aboutRun = errorRow(1, "run failed", { runId: 9 });
    const aboutTask = errorRow(2, "task failed", { runId: null, taskId: "AT-1-001" });
    const run = { ...foundRun(9, null), run: { ...runRow(9, null), itemId: "AT-1-001" } };

    const diagnostics = shapeDiagnostics(found({ errors: [aboutRun, aboutTask, ...repeats], runs: [run] }), nothingNamed, clean, AT);

    assert.deepEqual(diagnostics.errors.map((error) => [error.message.split(" ")[0], error.count]), [["Wolverine", 10], ["Failed", 10]]);
    assert.ok(diagnostics.errors[0].message.includes("#08df10f"));
    assert.equal(diagnostics.errors[0].firstAt.toISOString(), "2026-11-27T01:00:00.000Z");
    assert.equal(diagnostics.errors[0].lastAt.toISOString(), "2026-11-27T10:00:00.000Z");
  });

  it("keep at most 10 other errors, 10 runs and 20 failure reports", () => {
    const many = <T>(row: (id: number) => T) => Array.from({ length: 40 }, (_, index) => row(index + 1));
    const diagnostics = shapeDiagnostics(found({ errors: many((id) => errorRow(id, "e".repeat(id), { runId: null })), runs: many((id) => foundRun(id, null)), failureReports: many((id) => failureRow(id, "s")) }), nothingNamed, clean, AT);

    assert.deepEqual([diagnostics.errors.length, diagnostics.runs.length, diagnostics.failureReports.length], [10, 10, 20]);
    assert.equal(diagnostics.omittedForSize, undefined);
  });

  it("carry the named tasks with their logs and name the runs, tasks and failure reports the vault doesn't have", () => {
    const task = { task: { id: "AT-1-001", kind: "agent-task", title: "Fix D:/Notes/a", status: "blocked" as const }, logs: [errorRow(5, "no worktree", { taskId: "AT-1-001" })] };

    const diagnostics = shapeDiagnostics(found({ runs: [foundRun(9, null)], tasks: [task] }), { runIds: [9, 11], failureReportIds: [4], taskIds: ["AT-1-001", "AT-1-002"] }, clean, AT);

    assert.deepEqual(diagnostics.notFound, ["RUN-11", "AT-1-002", "FR-4"]);
    assert.deepEqual(diagnostics.tasks.map((entry) => [entry.id, entry.title, entry.logs[0].message]), [["AT-1-001", "Fix <vaults>/a", "no worktree"]]);
    assert.equal(diagnostics.collectedAt, "2026-11-27T10:00:00.000Z");
  });

  it("stay within 512 KB of JSON, dropping errors, failure reports and tasks before any run, and saying how many", () => {
    const logs = Array.from({ length: 20 }, (_, index) => errorRow(index + 1, `${index} ${"€".repeat(500)}`, { taskId: "AT-1" }));
    const tasks = Array.from({ length: 10 }, (_, index) => ({ task: { id: `AT-${index}`, kind: "agent-task", title: "t", status: "open" as const }, logs }));
    const runs = Array.from({ length: 10 }, (_, index) => foundRun(index + 1, null, { trace: longTrace(500) }));
    const errors = Array.from({ length: 10 }, (_, index) => errorRow(index + 100, `${"e".repeat(index + 1)} ${"€".repeat(1000)}`, { runId: null }));

    const diagnostics = shapeDiagnostics(found({ errors, runs, tasks }), nothingNamed, clean, AT);

    assert.ok(bytesOf(diagnostics) <= REPORT_LIMITS.diagnosticsBytes);
    assert.equal(diagnostics.omittedForSize, 10 - diagnostics.errors.length + 10 - diagnostics.tasks.length);
    assert.equal(diagnostics.errors.length, 0);
    assert.equal(diagnostics.runs.length, 10);
  });

  it("hold nothing PowerLoom can't store: no NUL and no half of a surrogate pair", () => {
    const cutInside = `${"x".repeat(499)}\u{1F600}`;
    const diagnostics = shapeDiagnostics(found({ runs: [foundRun(1, cutInside), foundRun(2, "a\0b\uDC00")] }), nothingNamed, clean, AT);

    assert.equal(diagnostics.runs[0].error, `${"x".repeat(499)}\uFFFD`);
    assert.equal(diagnostics.runs[1].error, "ab\uFFFD");
  });
});
