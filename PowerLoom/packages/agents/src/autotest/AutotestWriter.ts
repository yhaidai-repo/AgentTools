import { localItem, workItem } from "@powerloom/db";
import type { ToolDefinition } from "@agenttools/runtime";
import { eq } from "drizzle-orm";
import type { ReadLog } from "../evidence/ReadLog";
import type { TaskContext } from "../models/TaskContext";
import { docsReadInRun } from "../stage";
import type { RunWriter } from "../toolset/models/RunWriter";
import type { WriterRunContext } from "../toolset/models/WriterRunContext";
import type { WriterSettlement } from "../toolset/models/WriterSettlement";
import type { WriterTarget } from "../toolset/models/WriterTarget";
import { commitTestReport } from "./commitTestReport";
import type { AutotestDraft } from "./models/AutotestDraft";
import { missingOutputProblem } from "../toolset/missingOutputProblem";
import { createReportTool, REPORT_TOOL } from "./reportTool";
import { buildTaskTestMessage, buildTestMessage } from "./testMessage";

type ItemRow = typeof localItem.$inferSelect;
type WorkItemRow = typeof workItem.$inferSelect;

export const AUTOTEST_INTEGRATION = "writeTestReports";

// Autotest's tool as a granted writer (stage 2b, 2026-10-23): write_test_report (its bugs go through the shared bug_report of the Config's
// grant, user decision 2026-11-11); the first message
// carries the PBI's test cases, its plan and refinement and the previous report, or, for a task without a PBI, the task
// and the previous report. The report (TR) is written once the run succeeds; a report that waits for an
// answer sends the task back to open.
export class AutotestWriter implements RunWriter {
  readonly integration = AUTOTEST_INTEGRATION;
  commitDraft(): unknown { return this.draft; }

  private readonly draft: AutotestDraft = { report: null, tasks: [], captures: [] };
  private blocking: string[] = [];
  private pbi: WorkItemRow | null = null;

  constructor(private readonly context: TaskContext) {}

  tools(log: ReadLog): ToolDefinition<any>[] {
    return [createReportTool(this.draft, log)];
  }

  async contextBlocks(task: ItemRow, run: WriterRunContext): Promise<string[]> {
    const { deps } = this.context;

    this.pbi = await loadPbi(this.context, task);

    return [this.pbi ? await buildTestMessage(deps.db, deps.vaultRoot, task, this.pbi, run.repos) : await buildTaskTestMessage(deps.db, task, run.repos)];
  }

  // The commit lists the report and bugs as the run's outputs itself, so nothing is returned to list twice.
  async commit(target: WriterTarget): Promise<string[]> {
    if (!this.draft.report) {
      return [];
    }

    const { deps } = target;
    const extra = { commits: target.repos.commits, docsRead: await docsReadInRun(deps, target.runId), docsVault: deps.docsVaultName };

    this.blocking = (await commitTestReport(deps, target.task, this.pbi, target.runId, { report: this.draft.report }, { tasks: target.tasks, taskIds: target.taskIds }, extra, { rootRunId: target.rootRunId, stepKey: "test-report" })).blocking;

    return [];
  }

  completionProblem(): string | null {
    return missingOutputProblem(this.settlement(), REPORT_TOOL);
  }

  // The report is the task's output; one that isn't complete waits for the blocking items it created, when it has any.
  settlement(): WriterSettlement | null {
    if (!this.draft.report) {
      return { kind: "missing", output: "a test report (write_test_report)" };
    }

    return this.blocking.length > 0 ? { kind: "waits", ids: this.blocking, reason: "The test waits for its blocking items" } : null;
  }
}

// A test task without a PBI is tested as the task it is; one with a PBI needs the PBI imported.
async function loadPbi(context: TaskContext, task: ItemRow): Promise<WorkItemRow | null> {
  if (task.pbiId === null) {
    return null;
  }

  const [pbi] = await context.deps.db.select().from(workItem).where(eq(workItem.adoId, task.pbiId));

  if (!pbi) {
    throw new Error(`PBI-${task.pbiId} of ${task.id} isn't in PowerLoom.`);
  }

  return pbi;
}
