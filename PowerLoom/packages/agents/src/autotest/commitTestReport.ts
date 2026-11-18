import type { localItem, workItem } from "@powerloom/db";
import type { AgentDeps } from "../models/AgentDeps";
import { commitRunOutputs } from "../outputs/commitRunOutputs";
import type { RunStep } from "../outputs/models/RunStep";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import type { TestReport } from "./models/TestReport";
import { renderTestReport, resolveNewIds } from "./renderTestReport";

const ACTOR = "agent:autotest";
const REPORT_VERSION = 2;

type ItemRow = typeof localItem.$inferSelect;
type WorkItemRow = typeof workItem.$inferSelect;

// Writes a successful run (stage 2b, 2026-10-23: a granted writer, so the toolset has written the tasks and drafts
// already): the report (TR, numbered across the app for a task without a PBI). Returns the blocking items it
// created (the plan's approval, missing test data): a report that isn't complete waits for those, not for every task
// (the generic executor settles the task).
export async function commitTestReport(
  deps: Pick<AgentDeps, "db" | "powerloomUrl">,
  task: ItemRow,
  pbi: WorkItemRow | null,
  runId: number,
  draft: { report: TestReport },
  created: { tasks: CreatedTask[]; taskIds: string[] },
  extra: { commits: Record<string, string>; docsRead: string[]; docsVault: string },
  step: RunStep = { rootRunId: runId, stepKey: "test-report" },
  fetcher?: typeof fetch,
): Promise<{ blocking: string[] }> {
  const report = withResolvedIds(draft.report, created.taskIds);
  const data = { report, reportVersion: REPORT_VERSION, next: { taskIds: created.taskIds, reason: report.nextReason }, commits: extra.commits, docsRead: extra.docsRead };

  await commitRunOutputs(deps.powerloomUrl, runId, step, [{ kind: "items", payload: { executionId: null, items: [reportItem(task, pbi?.adoId ?? null, renderTestReport(report, created.taskIds), data)] } }], fetcher);

  return { blocking: report.status === "complete" ? [] : blockingIds(created.tasks, created.taskIds) };
}

// The report (TR, numbered across the app for a task without a PBI), final, under the task.
function reportItem(task: ItemRow, pbiId: number | null, body: string, data: object) {
  return {
    prefix: "TR", pbiId, kind: "test-report", vault: pbiId === null ? task.vault : null, parentId: task.id, title: `Test report: ${task.title}`.slice(0, 120), status: "final", assignee: ACTOR, body, data, output: true, createdByRun: true,
  };
}

function blockingIds(tasks: CreatedTask[], taskIds: string[]): string[] {
  return tasks.flatMap((created, index) => created.blocking && taskIds[index] ? [taskIds[index]] : []);
}

function withResolvedIds(report: TestReport, taskIds: string[]): TestReport {
  const resolve = (text: string) => resolveNewIds(text, taskIds);

  return {
    ...report,
    summary: resolve(report.summary),
    analysis: report.analysis.map((finding) => ({ ...finding, detail: resolve(finding.detail), resolution: resolve(finding.resolution) })),
    cases: report.cases.map((planned) => ({ ...planned, data: resolve(planned.data), expected: resolve(planned.expected), blockedBy: planned.blockedBy === null ? null : resolve(planned.blockedBy) })),
    results: report.results.map((result) => ({ ...result, observed: resolve(result.observed), bug: result.bug === null ? null : resolve(result.bug) })),
  };
}
