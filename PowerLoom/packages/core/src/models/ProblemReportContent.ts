import type { ProblemDiagnostics } from "./ProblemDiagnostics";
import type { ReportProblemInput } from "./ReportProblemInput";

/** The report as PowerLoom's drafts endpoint takes it: it refuses any other field. */
export interface ProblemReportContent extends Pick<ReportProblemInput, "vault" | "title" | "kind" | "component" | "severity" | "whatIDid" | "expected" | "actual" | "steps" | "frequency" | "workaround"> {
  actor: string;
  diagnostics: ProblemDiagnostics;
}
