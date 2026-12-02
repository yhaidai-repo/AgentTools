import type { DiagnosticRun } from "../models/DiagnosticRun";
import type { ProblemDiagnostics } from "../models/ProblemDiagnostics";

/** The diagnostics as a chat shows them: whole, but each run's trace events and tool calls only counted, since they
 *  can run to hundreds of KB; report.json carries them redacted like the rest. */
export function diagnosticsPreview(diagnostics: ProblemDiagnostics): object {
  return { ...diagnostics, runs: diagnostics.runs.map(runPreview) };
}

function runPreview(run: DiagnosticRun): object {
  const { calls, ...toolCalls } = run.toolCalls;
  const trace = run.trace && { total: run.trace.total, sent: run.trace.events.length, leftOut: run.trace.leftOut };

  return { ...run, trace, toolCalls: { ...toolCalls, sent: calls.length } };
}
