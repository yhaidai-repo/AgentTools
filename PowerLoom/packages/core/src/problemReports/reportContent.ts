import type { ProblemDiagnostics } from "../models/ProblemDiagnostics";
import type { ProblemReportContent } from "../models/ProblemReportContent";
import type { ReportProblemInput } from "../models/ReportProblemInput";
import type { TextCleaner } from "../models/TextCleaner";
import { REPORT_LIMITS } from "./problemReportLimits";

/** The report to post: what the chat wrote, redacted like the diagnostics, since it often quotes errors and paths. */
export function reportContent(input: ReportProblemInput, actor: string, diagnostics: ProblemDiagnostics, clean: TextCleaner): ProblemReportContent {
  return {
    vault: input.vault,
    actor: clean(actor, REPORT_LIMITS.name),
    title: clean(input.title, REPORT_LIMITS.title),
    kind: input.kind,
    component: clean(input.component, REPORT_LIMITS.component),
    severity: input.severity,
    whatIDid: clean(input.whatIDid, REPORT_LIMITS.text),
    expected: clean(input.expected, REPORT_LIMITS.text),
    actual: clean(input.actual, REPORT_LIMITS.text),
    steps: input.steps.map((step) => clean(step, REPORT_LIMITS.step)),
    frequency: input.frequency,
    workaround: input.workaround === undefined ? undefined : clean(input.workaround, REPORT_LIMITS.workaround),
    diagnostics,
  };
}
