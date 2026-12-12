import { localItem, workItem } from "@powerloom/db";
import type { ToolDefinition } from "@agenttools/runtime";
import { eq } from "drizzle-orm";
import type { ReadLog } from "../evidence/ReadLog";
import type { RepoAccess } from "../models/RepoAccess";
import type { TaskContext } from "../models/TaskContext";
import { docsReadInRun } from "../stage";
import type { RunWriter } from "../toolset/models/RunWriter";
import type { WriterRunContext } from "../toolset/models/WriterRunContext";
import type { WriterSettlement } from "../toolset/models/WriterSettlement";
import type { WriterTarget } from "../toolset/models/WriterTarget";
import { repoCatalogNames } from "../repos/agentRepos";
import { missingOutputProblem } from "../toolset/missingOutputProblem";
import { emptySuiteState } from "../testSuite/emptySuiteState";
import type { SuiteRunState } from "../testSuite/models/SuiteRunState";
import { prepareSuite } from "../testSuite/prepareSuite";
import { READ_TEST_SUITE_INTEGRATION } from "../testSuite/readTestSuiteIntegration";
import { reportWithSuite } from "../testSuite/reportWithSuite";
import { suiteBlocks } from "../testSuite/suiteBlocks";
import { suiteInputProblem } from "../testSuite/taskSuite";
import { maxRegressionCasesOf } from "./autotestOptions";
import { commitTestReport } from "./commitTestReport";
import type { AutotestDraft } from "./models/AutotestDraft";
import { buildRegressionMessage } from "./regressionMessage";
import { createReportTool, REPORT_TOOL } from "./reportTool";
import { buildTaskTestMessage, buildTestMessage } from "./testMessage";
import { loadSavedTestCases, type AdoTestCase, type TestReport } from "@powerloom/core";

type ItemRow = typeof localItem.$inferSelect;
type WorkItemRow = typeof workItem.$inferSelect;

export const AUTOTEST_INTEGRATION = "writeTestReports";

// Autotest's tool as a granted writer (stage 2b, 2026-10-23): write_test_report (its bugs go through the shared bug_report of the Config's
// grant, user decision 2026-11-11); the first message
// carries the PBI's test cases, its plan and refinement and the previous report, or, for a task without a PBI, the task
// and the previous report. The report (TR) is written once the run succeeds; a report that waits for an
// answer sends the task back to open. Every case the report plans is saved to the repo's test suite first (build mode: the block's repo, else the run's repo),
// and a regression replays the suite's Active cases in batches, settling again while cases remain (test suite, 2026-12-04).
export class AutotestWriter implements RunWriter {
  readonly integration = AUTOTEST_INTEGRATION;
  commitDraft(): unknown { return this.draft; }

  private readonly draft: AutotestDraft = { report: null, tasks: [], captures: [] };
  private blocking: string[] = [];
  private pbi: WorkItemRow | null = null;
  private readonly suite: SuiteRunState = emptySuiteState();
  private hasMoreBatches = false;

  constructor(private readonly context: TaskContext) {}

  tools(log: ReadLog): ToolDefinition<any>[] {
    return [createReportTool(this.draft, log, this.suite, () => this.savedTestCases())];
  }

  private async savedTestCases(): Promise<AdoTestCase[]> {
    return this.pbi ? await loadSavedTestCases(this.context.deps.db, this.pbi.adoId) : [];
  }

  inputProblem(task: ItemRow): string | null {
    return suiteInputProblem(task);
  }

  async contextBlocks(task: ItemRow, run: WriterRunContext): Promise<string[]> {
    await this.readSuite(task, run.repos);

    return this.suite.scope.mode === "regression" ? [await buildRegressionMessage(this.context.deps.db, task, this.suite, run.repos)] : [await this.buildMessage(task, run), ...suiteBlocks(this.suite, this.canReadSuite())];
  }

  private async buildMessage(task: ItemRow, run: WriterRunContext): Promise<string> {
    const { deps } = this.context;

    this.pbi = await loadPbi(this.context, task);

    return this.pbi ? await buildTestMessage(deps.db, deps.vaultRoot, task, this.pbi, run.repos) : await buildTaskTestMessage(deps.db, task, run.repos);
  }

  private async readSuite(task: ItemRow, repos: RepoAccess): Promise<void> {
    const { deps, agent } = this.context;

    Object.assign(this.suite, await prepareSuite(deps, task, repoCatalogNames(repos.repos), maxRegressionCasesOf(agent)));
  }

  private canReadSuite(): boolean {
    return this.context.agent.capabilities.integrations?.[READ_TEST_SUITE_INTEGRATION] === true;
  }

  // The commit lists the report and bugs as the run's outputs itself, so nothing is returned to list twice.
  async commit(target: WriterTarget): Promise<string[]> {
    if (!this.draft.report) {
      return [];
    }

    const { deps } = target;
    const extra = { commits: target.repos.commits, docsRead: await docsReadInRun(deps, target.runId), docsVault: deps.docsVaultName };
    const report = await this.reportWithSuite(target, this.draft.report);

    this.blocking = (await commitTestReport(deps, target.task, this.pbi, target.runId, { report }, { tasks: target.tasks, taskIds: target.taskIds }, extra, { rootRunId: target.rootRunId, stepKey: "test-report" })).blocking;

    return [];
  }

  // The suite first (so the report's cases carry their ids in it), then the report. A commit that replays in a new process reads the suite again.
  private async reportWithSuite(target: WriterTarget, report: TestReport): Promise<TestReport> {
    if (!this.suite.loaded) {
      await this.readSuite(target.task, target.repos);
    }

    const stored = await reportWithSuite(target.deps, { task: target.task, runId: target.runId, commits: target.repos.commits }, report, this.suite);

    this.hasMoreBatches = stored.hasMoreBatches;

    return stored.report;
  }

  completionProblem(): string | null {
    return missingOutputProblem(this.settlement(), REPORT_TOOL);
  }

  // The report is the task's output; one that isn't complete waits for the blocking items it created, when it has any.
  settlement(): WriterSettlement | null {
    if (!this.draft.report) {
      return { kind: "missing", output: "a test report (write_test_report)" };
    }

    if (this.blocking.length > 0) {
      return { kind: "waits", ids: this.blocking, reason: "The test waits for its blocking items" };
    }

    return this.hasMoreBatches ? { kind: "again", reason: "The regression has cases left for its next run" } : null;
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
