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
  diagnosticsBytes: 64 * 1024,
} as const;

export const DIAGNOSTIC_LIMITS = {
  errors: 30,
  errorChars: 1000,
  runs: 10,
  runErrorChars: 500,
  failureReports: 20,
  tasks: 10,
  taskIdChars: 40,
  attention: 20,
  detailChars: 500,
} as const;
