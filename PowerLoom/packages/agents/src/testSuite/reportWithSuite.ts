import type { TestReport } from "../autotest/models/TestReport";
import type { AgentDeps } from "../models/AgentDeps";
import type { ItemRow } from "../models/ItemRow";
import { regressionHasMore, withEarlierBatches } from "./earlierBatches";
import type { SuiteRunState } from "./models/SuiteRunState";
import { saveSuiteCases } from "./saveSuiteCases";
import { suiteBuild } from "./suiteBuild";
import { unsavedSuiteCases } from "./unsavedSuiteCases";
import { withSuite } from "./withSuite";

/** The report as the commit stores it, and whether the run's regression has another batch. */
export interface SuiteReport {
  report: TestReport;
  hasMoreBatches: boolean;
}

// Saves the report's cases and results to the repo's suite (nothing, for a run with no repo), then adds what the commit knows of the suite to the report:
// the saved cases' ids, what changed, and, in a regression, the batches that ran before. The suite is saved first, so the stored report cites ids that exist.
export async function reportWithSuite(deps: Pick<AgentDeps, "powerloomUrl" | "docsVaultName">, run: { task: ItemRow; runId: number; commits: Record<string, string> }, report: TestReport, state: SuiteRunState, fetcher: typeof fetch = fetch): Promise<SuiteReport> {
  const build = suiteBuild(run.task, state, run.commits);
  const context = { taskId: run.task.id, runId: run.runId, build, date: new Date().toISOString().slice(0, 10) };
  const saved = state.scope.repos.length === 0 ? unsavedSuiteCases(report) : await saveSuiteCases(deps, report, state, context, fetcher);

  return { report: withEarlierBatches(withSuite(report, saved, state, build), state), hasMoreBatches: regressionHasMore(report, state) };
}
