import type { CaseResult } from "../models/autotest/CaseResult";
import type { TestReport } from "../models/autotest/TestReport";

const VERDICTS: CaseResult["verdict"][] = ["pass", "fail", "blocked", "not_run"];

// The report's regression section: one row per feature with its verdict counts, the Drafts left out and the cases waiting for the next run. Only a regression has it.
export function regressionSection(report: TestReport): string[] {
  if (report.mode !== "regression") {
    return [];
  }

  const rows = featuresOf(report).map((feature) => `| ${feature} | ${VERDICTS.map((verdict) => countOf(report, feature, verdict)).join(" | ")} |`);
  const table = ["| Feature | Pass | Fail | Blocked | Not run |", "|---|---|---|---|---|", ...rows].join("\n");
  const left = [`Skipped Draft cases: ${report.suite?.skippedDrafts ?? 0}`, `Cases left for the next run: ${report.suite?.remaining ?? 0}`].join("\n");

  return ["## Regression", `${table}\n\n${left}`];
}

// What the run did to the repo's suite: the cases it added or changed, those the suite refused, and why a save failed.
export function suiteChangesSection(report: TestReport): string[] {
  const changes = (report.suiteChanges ?? []).map((change) => `- ${change.kind} ${change.id ?? ""} "${change.title}"${change.reason ? `: ${change.reason}` : ""}`.replace("  ", " "));
  const problem = report.suiteProblem ? [`Not fully saved: ${report.suiteProblem}`] : [];

  return changes.length + problem.length > 0 ? ["## Suite changes", [...changes, ...problem].join("\n")] : [];
}

function featuresOf(report: TestReport): string[] {
  return [...new Set(report.cases.map((planned) => planned.feature ?? "(unknown)"))].sort();
}

function countOf(report: TestReport, feature: string, verdict: CaseResult["verdict"]): number {
  const titles = report.cases.filter((planned) => (planned.feature ?? "(unknown)") === feature).map((planned) => planned.title);

  return report.results.filter((result) => result.verdict === verdict && titles.includes(result.case)).length;
}
