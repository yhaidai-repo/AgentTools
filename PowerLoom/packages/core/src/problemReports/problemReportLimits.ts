// What a report holds: the input's bounds mirror the backend's (ProblemReportLimits), so a chat hears of them before
// the call; the diagnostics' bounds are this side's.
export const REPORT_LIMITS = {
  name: 100,
  title: 120,
  component: 60,
  text: 4000,
  steps: 20,
  step: 500,
  workaround: 2000,
  files: 5,
  fileName: 120,
  // Room for the reported runs' traces (user request 2026-12-02: a report carries everything done); the backend's
  // MaxDiagnosticsBytes is the same.
  diagnosticsBytes: 512 * 1024,
} as const;

export const DIAGNOSTIC_LIMITS = {
  // Errors outside the reported runs and tasks are rarely about the problem: a few, after repeats are merged.
  errors: 10,
  errorRowsRead: 200,
  errorChars: 1000,
  runs: 10,
  runErrorChars: 500,
  // A run with its trace, tool calls and logs gets at most runBytes, and all runs together at most runsBytes, so ten
  // runs still fit beside the rest; the trace takes what its tool calls and logs leave.
  runBytes: 96 * 1024,
  runsBytes: 384 * 1024,
  traceEventChars: 1000,
  toolCalls: 50,
  toolsPerRun: 50,
  logChars: 500,
  failureReports: 20,
  tasks: 10,
  taskIdChars: 40,
  taskTitleChars: 200,
  attention: 20,
  detailChars: 500,
} as const;
