import type { StoredTraceEvent } from "@agenttools/usage";
import { traceEventName, traceEventSummary } from "../agentRuns/traceEvents";
import { runRef } from "../agentRuns/vaultRuns";
import type { DiagnosticRun } from "../models/DiagnosticRun";
import type { DiagnosticToolCalls } from "../models/DiagnosticToolCalls";
import type { DiagnosticTrace } from "../models/DiagnosticTrace";
import type { DiagnosticTraceEvent } from "../models/DiagnosticTraceEvent";
import type { FoundRun } from "../models/FoundRun";
import type { TextCleaner } from "../models/TextCleaner";
import { diagnosticLog, optional } from "./diagnosticText";
import { fittedTrace } from "./fittedTrace";
import { DIAGNOSTIC_LIMITS } from "./problemReportLimits";

// Bookkeeping that tells nothing about what the run did: token counts, rate limits and progress ticks.
const BOOKKEEPING: ReadonlySet<string> = new Set(["usage", "rate_limit", "session_progress", "tool_progress"]);
const NAME_CHARS = 200;

/** A reported run within about `maxBytes`: its facts, tool calls and logs whole, its trace in the room they leave. */
export function runEntry(found: FoundRun, maxBytes: number, clean: TextCleaner): DiagnosticRun {
  const facts = runFacts(found, clean);
  const traceBytes = maxBytes - Buffer.byteLength(JSON.stringify(facts));

  return { ...facts, trace: found.trace === null ? null : traceEntry(found.trace, traceBytes, clean) };
}

function runFacts({ run, toolCounts, toolCalls, logs }: FoundRun, clean: TextCleaner): Omit<DiagnosticRun, "trace"> {
  return {
    id: runRef(run.id),
    stage: run.stage,
    outcome: run.outcome,
    error: optional(run.error, (error) => clean(error, DIAGNOSTIC_LIMITS.runErrorChars)),
    startedAt: run.startedAt,
    endedAt: run.endedAt,
    taskId: run.itemId,
    toolCalls: toolCallsEntry({ toolCounts, toolCalls }, clean),
    logs: logs.map((row) => diagnosticLog(row, clean, DIAGNOSTIC_LIMITS.logChars)),
  };
}

function toolCallsEntry({ toolCounts, toolCalls }: Pick<FoundRun, "toolCounts" | "toolCalls">, clean: TextCleaner): DiagnosticToolCalls {
  const total = toolCounts.reduce((sum, count) => sum + count.calls, 0);

  return {
    total,
    failed: toolCounts.reduce((sum, count) => sum + count.failed, 0),
    perTool: toolCounts.map(({ tool, calls, failed }) => ({ tool, calls, failed })),
    calls: toolCalls.map((call) => ({ at: call.at, tool: call.tool, outcome: call.ok ? "ok" : "error", durationMs: call.durationMs, error: optional(call.error, (error) => clean(error, DIAGNOSTIC_LIMITS.detailChars)) })),
    leftOut: Math.max(0, total - toolCalls.length),
  };
}

function traceEntry(events: StoredTraceEvent[], maxBytes: number, clean: TextCleaner): DiagnosticTrace {
  const telling = events.filter((event) => !BOOKKEEPING.has(event.type));
  const fitted = fittedTrace(telling.map((event) => traceEvent(event, clean)), maxBytes);

  return { total: events.length, events: fitted.events, leftOut: [...bookkeepingLine(events.length - telling.length), ...fitted.leftOut] };
}

function traceEvent(event: StoredTraceEvent, clean: TextCleaner): DiagnosticTraceEvent {
  return { seq: event.seq, at: event.at, type: event.type, name: clean(traceEventName(event), NAME_CHARS), text: clean(traceEventSummary(event), DIAGNOSTIC_LIMITS.traceEventChars) };
}

function bookkeepingLine(count: number): string[] {
  return count > 0 ? [`${count} usage, rate-limit and progress events`] : [];
}
