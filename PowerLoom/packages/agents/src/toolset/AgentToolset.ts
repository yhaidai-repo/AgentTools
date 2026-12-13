import type { AgentEvent, ToolDefinition } from "@agenttools/runtime";
import type { Action, ActionAgentRun, ActionContext, OfferedTool, OutsideAccessContext } from "@powerloom/core";
import { localItem, type PowerLoomDb } from "@powerloom/db";
import { ADO_INTEGRATION, createAdoTools } from "../ado/adoTools";
import type { AgentRunSession } from "../AgentRunSession";
import { createAttachmentTool } from "../attachmentTools";
import { createAttachmentSource } from "../sandbox/attachmentSource";
import { createAzureTools } from "../azure/azureTools";
import { mongoGroups } from "../azure/mongoGroups";
import { RESEARCH_RESULT_INTEGRATION, ResearchResultWriter } from "../betterResearch/ResearchResultWriter";
import { TechWriterWriter, WRITE_NOTES_INTEGRATION } from "../techWriter/TechWriterWriter";
import { VAULT_REVIEW_INTEGRATION, VaultReviewWriter } from "../vaultReview/VaultReviewWriter";
import { PlanWriter, WRITE_PLAN_INTEGRATION } from "../planning/PlanWriter";
import { ImplementationWriter, WRITE_IMPLEMENTATION_INTEGRATION } from "../implementation/ImplementationWriter";
import { FIX_TASK_TYPE } from "../fix/fixTaskType";
import { FixWriter } from "../fix/FixWriter";
import { RefinementWriter, WRITE_REFINEMENT_INTEGRATION } from "../betterRefinement/RefinementWriter";
import { BETTER_REVIEW_INTEGRATION, BetterReviewWriter } from "../betterReview/BetterReviewWriter";
import { DEMONSTRATION_INTEGRATION, DemonstrationWriter } from "../demonstration/DemonstrationWriter";
import { demonstrationTools } from "../demonstration/toolPolicy";
import { AUTOTEST_INTEGRATION, AutotestWriter } from "../autotest/AutotestWriter";
import { READ_CODE_RULES_INTEGRATION } from "../codeRules/readCodeRulesIntegration";
import { READ_TEST_SUITE_INTEGRATION } from "../testSuite/readTestSuiteIntegration";
import { testSuiteWriteTools } from "../testSuite/testSuiteWriteTools";
import { WRITE_TEST_SUITE_INTEGRATION } from "../testSuite/writeTestSuiteIntegration";
import { ownTools } from "./ownTools";
import { CONFLUENCE_INTEGRATION, createConfluenceTools } from "../confluenceTools";
import { DEVHUB_INTEGRATION, createDevHubTools } from "../devHubTools";
import { BROWSER_INTEGRATION, createBrowserToolset } from "../browser/browserToolset";
import { createSandboxTools, sandboxGrantOf } from "../sandbox/sandboxTools";
import { DuplicateGuard } from "../DuplicateGuard";
import { commitPendingEstimate } from "../estimate/commitPendingEstimate";
import { createEstimateTools, ESTIMATE_INTEGRATION, offersEstimate } from "../estimate/estimateTool";
import { REPORT_BUGS_INTEGRATION } from "../reportBug/reportBugsIntegration";
import { REPLY_TO_MAIL_INTEGRATION } from "../mailReply/replyToMailIntegration";
import { RunEstimate } from "../estimate/RunEstimate";
import { withEstimateFirst } from "../estimate/withEstimateFirst";
import { withLimitNotes } from "../limits/limitNotes";
import type { RunUse } from "../limits/models/RunUse";
import { RunMeter } from "../limits/RunMeter";
import { subAgentTurnLimitOf } from "../limits/subAgentTurnLimit";
import { ReadLog } from "../evidence/ReadLog";
import { recordReads } from "../evidence/recordReads";
import type { CaptureDraft } from "../models/CaptureDraft";
import type { TaskContext } from "../models/TaskContext";
import { createReadRefTools } from "../pbiContext/readRefTool";
import { commitResult } from "../result/commitResult";
import { createResultTool, RESULT_TOOL } from "../result/resultTool";
import { RunResult } from "../result/RunResult";
import { listReposTool } from "../refinement/refinementTools";
import { repoCatalogNames } from "../repos/agentRepos";
import { READ_REPOS_INTEGRATION } from "../repos/openRepos";
import { sqlGroups } from "../sqlGroups";
import { createGitHubReadTools, GITHUB_READ_INTEGRATION } from "../github/githubReadTools";
import { createGitHubWriteTools, GITHUB_WRITE_INTEGRATION } from "../github/githubWriteTools";
import { GitHubWorkspace } from "../github/GitHubWorkspace";
import { createGoogleDriveTools, GOOGLE_DRIVE_INTEGRATION } from "../googleDrive/googleDriveTools";
import { createAgentDocTools, dailyGuard } from "../stage";
import { actionAgentRunOf } from "../actionAgentRunOf";
import { actionToolOf, stagedActionToolOf } from "../actionTool";
import { runActionContext } from "../runActionContext";
import { createCoordinationRecordTools } from "../coordinator/coordinationRecordTools";
import { COORDINATOR_TOOLS_INTEGRATION, createCoordinatorTools } from "../coordinator/coordinatorTools";
import { COORDINATOR_REVIEWS_INTEGRATION, createCoordinatorReviewTools } from "../coordinator/reviews/coordinatorReviewTools";
import { coordinatorReviewSourcesOf } from "../coordinator/reviews/coordinatorReviewSources";
import type { CoordinatorSources } from "../coordinator/models/CoordinatorSources";
import { CUSTOM_ACTIONS_SOURCE, EVERY_AGENT, captureDraftAction, createTaskAction, flowMarkersOf, getSkillAction, proposeFactAction, readCodeRulesAction, readTestSuiteAction, replyToMailAction, reportBugAction, reportFailureAction, runConfigOf, runModelOf, runRef, type RunHandoff, type UserAction } from "@powerloom/core";
import { basename } from "node:path";
import { addRunOutputs } from "../tasks/runOutputs";
import { closedItemsOf } from "../tasks/waiting";
import { commitStep } from "../tasks/commitStep";
import { askedDependencyOutputs, createdTaskOutputs, idsOf, taskAlias } from "../taskCreation/commitCreatedTasks";
import { commitRunOutputs } from "../outputs/commitRunOutputs";
import type { RunOutput } from "../outputs/models/RunOutput";
import { stagedTaskCreation } from "../taskCreation/stagedTaskCreation";
import { createHandOffTool } from "../handoff/handOffTool";
import { RefusedUserChoices } from "../handoff/RefusedUserChoices";
import { assignableTypesOf } from "../taskCreation/assignableTypesOf";
import { flowKeyOf } from "../taskCreation/taskFlowData";
import { joinedOpenTaskOf, loopRefusalOf } from "../taskCreation/flowCalls";
import type { JoinGuard } from "../taskCreation/joinNote";
import type { LoopGuard } from "../taskCreation/loopProblems";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import type { TaskCreationLimits } from "../taskCreation/models/TaskCreationLimits";
import { commitCaptures, stagedVaultCapture } from "../vaultCapture";
import { createFetchDocumentTools } from "../webDocuments/fetchDocumentTool";
import type { WebDocumentRun } from "../webDocuments/models/WebDocumentRun";
import { createWebDocumentTools } from "../webDocuments/webDocumentTools";
import { webDocumentRun, webDocumentsBlock } from "../webDocuments/webDocuments";
import { WebPageTexts } from "../webDocuments/WebPageTexts";
import { createReadWebPageTools } from "../webSearch/readWebPageTool";
import { createWebSearchTools } from "../webSearch/webSearchTools";
import { POWERLOOM_WEB_INTEGRATION } from "../webSearch/powerloomWebIntegration";
import type { CommittedToolset } from "./models/CommittedToolset";
import type { ToolGroup } from "./models/ToolGroup";
import type { RunWriter } from "./models/RunWriter";
import type { ResultFormat } from "../result/models/ResultFormat";
import { withOnlyGranted } from "./onlyGranted";
import { INSPECTION_REPORT_INTEGRATION, InspectionWriter, resultFormatOf } from "../inspection/InspectionWriter";
import type { WriterSettlement } from "./models/WriterSettlement";
import type { WriterTarget } from "./models/WriterTarget";
import type { ToolsetInput } from "./models/ToolsetInput";
import { depthOf, taskLimits } from "./taskLimits";
import { AGENT_SESSION_SOURCE, AUTO_COORDINATION_SOURCE, grantSource, HAND_ON_SOURCE, offeredTools, READ_AZURE_SOURCE, SKILLS_SOURCE, toolsOf } from "./toolSources";
import { AutoCoordination } from "../coordinator/AutoCoordination";
import { executionFlowBlock, executionFlowUnavailable } from "../coordinator/executionFlow/executionFlowBlock";
import { loadExecutionFlow } from "../coordinator/executionFlow/loadExecutionFlow";
import { executionBudgetOf } from "../coordinator/coordinatorTools";
import { createResolveItemTool } from "../coordinator/resolveItemTool";
import { PbiDocumentCheck } from "../coordinator/PbiDocumentCheck";
import { approvalOfTask } from "../questions/autoAnswer";
import type { SessionAccess } from "../agentSessions/models/SessionAccess";
import { openAgentSessions } from "../agentSessions/openAgentSessions";
import { createSessionTools } from "../agentSessions/sessionTools";
import type { FlowWorkers } from "../flowWorkers/FlowWorkers";
import { openFlowWorkers } from "../flowWorkers/openFlowWorkers";
import { grantedActionTools } from "../userActions/grantedActionTools";
import { SCHEDULE_INTEGRATION } from "../workSchedule/scheduleIntegration";
import { schedulePromptSections } from "../workSchedule/schedulePromptSections";
import { createSchedulePlanTools, createScheduleReadTools } from "../workSchedule/scheduleTools";
import { readsWithoutAsking } from "../userActions/readsWithoutAsking";
import { RunActionApprover } from "../userActions/approvals/RunActionApprover";
import { runUserActionContext } from "../userActions/runUserActionContext";
import { userActionsOfRun } from "../userActions/userActionsToOffer";

type ItemRow = typeof localItem.$inferSelect;

// The tools every agent gets from its Config alone (user decision 2026-10-14: the user gives any agent any tool, no
// runner decides on its own): docs, the repos it opened plus the vault's catalog, its PBI, every integration switched
// on, the PBI's web pages, vault drafts, record_estimate when granted, hand_off to a person or the task types it may
// create, task_create for those task types, and write_result for what the run produced. A runner adds only its own result tools. Reads are recorded, so task_create's
// evidence can cite them in every agent.
// What the task's run config (data.runConfig) allows narrows the task types hand_off and task_create name; a person can
// always be asked. A task without one leaves them as its agent's Config has them.
export class AgentToolset {
  readonly tasks: CreatedTask[];
  private readonly refusedChoices = new RefusedUserChoices();
  readonly captures: CaptureDraft[];
  /** What record_estimate recorded; committed with commit(). */
  readonly estimate: RunEstimate;
  /** What write_result recorded; committed with commit(). */
  readonly result = new RunResult();
  /** The turns the run has used and its latest words (a limit stop's partial result). */
  readonly meter = new RunMeter();
  /** The output tools the Config grants (write_research_result, …), each committed with commit(). */
  private readonly writers: RunWriter[];
  private log: ReadLog | null = null;
  private offer: OfferedTool[] = [];
  /** The run's GitHub working copies while its agent has GitHub (write); removed by cleanUp(). */
  private readonly gitHub: GitHubWorkspace | null;
  private readonly committedSettlements = new Map<string, WriterSettlement | null>();
  private executionFlow = "";
  private calledWorkerTasks: string[] = [];
  private closedCalls: string[] = [];
  private documentCheck = PbiDocumentCheck.none();
  /** Asks the person before a user action that needs their yes. */
  private readonly actionApprover: RunActionApprover;
  /** The web pages the run read, shared by fetch_document and read_web_page. */
  private readonly webPages = new WebPageTexts();

  private constructor(
    private readonly context: TaskContext,
    private readonly session: AgentRunSession,
    private readonly task: ItemRow,
    private readonly input: ToolsetInput,
    private readonly webDocuments: WebDocumentRun | null,
    private readonly guard: DuplicateGuard,
    private readonly limits: TaskCreationLimits,
    /** The agent sessions the run may start, when its Config names agents and the runner lends slots; null: no session tools. */
    private readonly sessions: SessionAccess | null,
    /** The run's workers when its task belongs to an orchestrated flow; null for any other. */
    private readonly flowWorkers: FlowWorkers | null,
    /** What the run resolves in a person's place when it is the Coordinator of an Auto orchestrated flow; null for any other run. */
    private readonly autoCoordination: AutoCoordination | null,
    /** The user actions of the task's vault, loaded when the agent is granted one there. */
    private readonly userActions: UserAction[] = [],
  ) {
    this.tasks = input.tasks ?? [];
    this.captures = input.captures ?? [];
    this.actionApprover = new RunActionApprover(context, task, session.runId);
    this.estimate = new RunEstimate(offersEstimate(context.agent));
    this.writers = input.writers ?? grantedWriters(context, task);
    this.result.useFormat(this.resultFormat());
    this.gitHub = context.agent.capabilities.integrations?.[GITHUB_WRITE_INTEGRATION] === true ? new GitHubWorkspace(context.deps.repoCache, session.runId, task.id, `PowerLoom (${context.agent.label})`) : null;
  }

  /** The run is ending: the agent sessions still running are stopped, and their slots and costs settled (within a grace), so
   *  the run's budget and its trace have what they cost. Safe to call again. */
  async endSessions(): Promise<void> {
    await this.sessions?.calls.stopAll();
  }

  /** Removes what the run left on this PC (its GitHub working copies); what it pushed stays on GitHub. */
  async cleanUp(): Promise<void> {
    await this.endSessions();
    await this.gitHub?.cleanUp();
  }

  static async open(context: TaskContext, session: AgentRunSession, task: ItemRow, input: ToolsetInput): Promise<AgentToolset> {
    const depth = input.depth ?? depthOf(task);
    const webDocuments = await webDocumentRun(context, task, session.runId);
    const guard = input.guard ?? (task.pbiId === null ? DuplicateGuard.none() : await DuplicateGuard.load(context.deps.db, task.pbiId));
    const limits = await taskLimits(context, task.pbiId, depth);
    const flowWorkers = input.isAgentSession ? null : await openFlowWorkers(context, task, session.runId);
    const sessions = await openAgentSessions(context, session, task, input, flowWorkers);
    const autoCoordination = flowWorkers?.isAutoEntry ? await AutoCoordination.open(context.deps.db, { powerloomUrl: context.deps.powerloomUrl, runId: session.runId }, flowWorkers.executionId) : null;

    const userActions = await userActionsOfRun(context.deps.userActions, context.agent, task.vault);

    const toolset = new AgentToolset(context, session, task, input, webDocuments, guard, limits, sessions, flowWorkers, autoCoordination, userActions);

    await toolset.holdOpenActionApprovals();
    await toolset.readExecutionFlow();
    await toolset.readPbiDocuments();

    return toolset;
  }

  private async readPbiDocuments(): Promise<void> {
    if (this.flowWorkers?.isCoordinator && this.task.pbiId !== null) {
      this.documentCheck = await PbiDocumentCheck.open(this.context.deps.db, this.task.pbiId);
    }
  }

  // An agent session's task row is never written, so it asked nothing.
  private async holdOpenActionApprovals(): Promise<void> {
    if (!this.input.isAgentSession) {
      await this.actionApprover.holdOpenQuestions();
    }
  }

  // The Coordinator of an orchestrated flow is shown the whole flow when each run begins (user decision 2026-11-30); any other run reads none.
  private async readExecutionFlow(): Promise<void> {
    if (!this.flowWorkers?.isCoordinator) {
      return;
    }

    try {
      const view = await loadExecutionFlow(this.context.deps, this.flowWorkers.executionId, { pbiId: this.task.pbiId, vault: this.task.vault }, () => executionBudgetOf(this.coordinatorSources()));

      this.executionFlow = view ? executionFlowBlock(view) : "";
    } catch (error) {
      this.executionFlow = executionFlowUnavailable(this.flowWorkers.executionId, error);
    }
  }

  /** The first message's block about the Coordinator's whole flow (<execution-flow>); empty for any other run, and when the flow can't be read. */
  executionFlowBlock(): string {
    return this.executionFlow;
  }

  /** The first message's block of what waits in an Auto orchestrated execution for its Coordinator; empty for any other run. */
  openItemsBlock(): string {
    return this.autoCoordination?.block() ?? "";
  }

  /** The questions the run's task waits for before it may call a worker of its flow. */
  approvalWaits(): string[] {
    return this.flowWorkers?.approvalWaits() ?? [];
  }

  /** The questions the run's task waits for before a user action it asked to run may run. */
  actionApprovalWaits(): string[] {
    return this.actionApprover.waits();
  }

  /** Whether the run met a choice only the user makes: it asked one, or tried to and was refused. */
  leftUserChoice(): boolean {
    return this.refusedChoices.any || this.tasks.some((task) => task.userDecides === true);
  }

  /** The tasks the committed run called its flow's workers with, which the run's task waits for. */
  workerTasks(): string[] {
    return this.calledWorkerTasks;
  }

  /** The worker tasks that were open when the run began and closed while it ran: they hold nothing, and the task runs again to read them. */
  closedWorkerTasks(): string[] {
    return this.closedCalls;
  }

  /** The first message's block of the PBI's web pages still to read; empty when there are none. */
  webDocumentsBlock(): string {
    return webDocumentsBlock(this.webDocuments);
  }

  /** The shared tools, once the first message is final: it is source S0 of the read log. Each result ends with what the
   *  run has used of its turns and budget. */
  tools(firstMessage: string): ToolDefinition<any>[] {
    this.log = new ReadLog(firstMessage);

    const { agent } = this.context;
    const run = actionAgentRunOf(this.context, this.session, this.task, this.log, this.input.repos);
    const reading = withOnlyGranted(agent, this.readingGroups(run), RESULT_TOOL);
    const writing = withOnlyGranted(agent, this.writingGroups(this.log, run), RESULT_TOOL);

    this.offer = offeredTools([...reading, ...writing]);

    return withLimitNotes([...recordReads(toolsOf(reading), this.log), ...toolsOf(writing)], () => this.use(), RESULT_TOOL);
  }

  /** What tools() gave the run, each with what gave it, for the Tools tab. */
  get offered(): OfferedTool[] {
    return this.offer;
  }

  /** What the run has read, for the runner's own result tools; exists once tools() was called. */
  get readLog(): ReadLog {
    if (!this.log) {
      throw new Error("the toolset's read log exists once tools() was called with the first message");
    }

    return this.log;
  }

  observe(event: AgentEvent): void {
    this.log?.observe(event);
    this.meter.observe(event);
  }

  /** Writes what the shared tools noted into arrays of its own (a runner that lent its draft's arrays commits those with
   *  the draft): the tasks created, the drafts captured, the result, all listed in the run's outputs; and the estimate. */
  async commit(runId: number, stoppedEarly = false): Promise<CommittedToolset> {
    return this.commitAll(this.context.deps, runId, stoppedEarly);
  }

  // The created tasks are one step PowerLoom numbers and places, journaled per root run. With a writer that saves with the tasks (the
  // refinement) that step is sent inside the writer's own (KI-017): a save that fails takes back the follow-up tasks made before it, so a run
  // never ends half done; the run then fails and is counted. Until PowerLoom numbers them the tasks are named `new:<n>`.
  private async commitAll(deps: TaskContext["deps"], runId: number, stoppedEarly: boolean): Promise<CommittedToolset> {
    const repos = repoCatalogNames(this.input.repos.repos);
    const target = { pbiId: this.task.pbiId, vault: this.task.vault, parentTaskId: this.task.id, agent: this.context.agent.id, runId, depth: this.limits.depth, docsVault: deps.docsVaultName, repos, flow: flowMarkersOf(this.task), flowKey: flowKeyOf(this.task), approval: approvalOfTask(this.task.data), runModel: runModelOf(this.task.data) };
    const root = this.session.commitRootRunId ?? runId;
    const tasks = this.input.tasks ? [] : this.tasks;
    const taskStep = { outputs: [...(await createdTaskOutputs(deps.db, target, tasks)), ...askedDependencyOutputs(tasks)], ids: null as string[] | null };
    const withWriter = this.writers.some((writer) => writer.savesWithTasks);
    let taskIds = withWriter ? tasks.map((_task, index) => taskAlias(index)) : await this.commitTaskStep(deps, runId, root, taskStep.outputs);

    this.result.resolveCreated(taskIds);

    const captureIds: string[] = [];
    if (!this.input.captures && this.task.pbiId !== null) for (const capture of this.captures) {
      captureIds.push(...await commitStep(deps.db, root, runId, "capture", capture, async tx => {
        const ids = await commitCaptures(tx, runId, this.task.pbiId!, this.task.id, [capture]);
        await addRunOutputs(tx, runId, ids);
        return ids;
      }));
    }

    const writerIds = await this.commitWriters({ deps, task: this.task, runId, rootRunId: root, agentId: this.context.agent.id, tasks, taskIds, handoffs: handoffsOf(tasks, taskIds), repos: this.input.repos, result: this.result.latest, stoppedEarly, ...(withWriter ? { taskStep: { outputs: taskStep.outputs, committed: (ids: string[]) => { taskStep.ids = ids; } } } : {}) });

    if (withWriter) {
      taskIds = taskStep.ids ?? await this.commitTaskStep(deps, runId, root, taskStep.outputs);
      this.result.resolveCreated(taskIds);
    }

    await this.noteWorkerTasks(tasks, taskIds);

    const resultOutput = await commitResult(deps.powerloomUrl, { rootRunId: root, stepKey: "result" }, { runId, taskId: this.task.id, pbiId: this.task.pbiId, agent: this.context.agent.id }, this.result.latest);

    await addRunOutputs(deps.db, runId, [...writerIds, ...taskIds, ...captureIds, ...(resultOutput ? [resultOutput] : [])]);
    await this.writeEstimate(runId, root);

    return { taskIds, captureIds };
  }

  // What the task waits for: the run's own calls and what earlier runs called that is not settled yet (a Coordinator woken to resolve what
  // waits ends its run while workers still work). What was open when the run began and closed meanwhile is noted apart: it releases the task.
  private async noteWorkerTasks(tasks: CreatedTask[], taskIds: string[]): Promise<void> {
    if (!this.flowWorkers) {
      return;
    }

    const stillOpen = await this.flowWorkers.openCalls();

    this.calledWorkerTasks = [...new Set([...this.flowWorkers.workerTasksOf(tasks, taskIds), ...stillOpen])];
    this.closedCalls = this.flowWorkers.closedSinceStart(stillOpen);
  }

  private async writeEstimate(runId: number, rootRunId: number): Promise<void> {
    const target = { pbiId: this.task.pbiId, taskId: this.task.id, runId, agent: this.context.agent.id };

    await commitPendingEstimate(this.context.deps.powerloomUrl, rootRunId, target, this.estimate);
  }

  private async commitTaskStep(deps: TaskContext["deps"], runId: number, root: number, outputs: RunOutput[]): Promise<string[]> {
    return outputs.length === 0 ? [] : idsOf(await commitRunOutputs(deps.powerloomUrl, runId, { rootRunId: root, stepKey: "tasks" }, outputs));
  }

  private use(): RunUse {
    const { agent } = this.context;

    const limits = this.input.runLimits ?? { maxTurns: agent.limits.maxTurns, budgetUsd: agent.budgets.perRunUsd };

    return { turns: this.meter.toolCalls, maxTurns: limits.maxTurns, subAgentTurns: this.meter.subAgentTurns, subAgentMaxTurns: subAgentTurnLimitOf(agent), spentUsd: this.session.spentUsd, budgetUsd: limits.budgetUsd };
  }

  /** A granted writer's output is its run's work (a review's comments): the run keeps it at any early stop. */
  keepsStagedOutput(): boolean {
    return this.writers.some((writer) => writer.keepsStagedOnCheckpoint === true);
  }

  /** A run its turns or time stopped: only its result, as a checkpoint. What it staged (tasks, captures, the writers'
   *  outputs, the estimate) isn't committed; the next run continues the conversation and makes those calls again. */
  async commitCheckpoint(runId: number): Promise<void> {
    const { deps } = this.context;
    await commitResult(deps.powerloomUrl, { rootRunId: runId, stepKey: "checkpoint" }, { runId, taskId: this.task.id, pbiId: this.task.pbiId, agent: this.context.agent.id }, this.result.latest);
  }

  private handOffProblem(task: CreatedTask, earlier: readonly CreatedTask[]): string | null {
    return this.writers.map((writer) => writer.handOffProblem?.(task, earlier) ?? null).find((problem) => problem !== null) ?? this.documentCheck.problemOfTask(task, this.readLog);
  }

  /** What the granted writers' outputs say about the task's end (see WriterSettlement). */
  settlements(): WriterSettlement[] {
    return this.writers.map((writer) => this.committedSettlements.has(writer.integration) ? this.committedSettlements.get(writer.integration)! : writer.settlement?.() ?? null).filter((settlement): settlement is WriterSettlement => settlement !== null);
  }

  /** What the first message gets besides the task: what the granted writers add (a draft, a note to actualize) and what a
   *  person decided about the user actions the task asked to run. */
  async contextBlocks(): Promise<string[]> {
    const run = { runId: this.session.runId, repos: this.input.repos, session: this.session };
    const blocks = await Promise.all(this.writers.map((writer) => writer.contextBlocks?.(this.task, run) ?? []));

    return [...blocks.flat(), await this.decidedActionsBlock()];
  }

  private async decidedActionsBlock(): Promise<string> {
    return this.userActions.length === 0 ? "" : this.actionApprover.decidedBlock(this.userActions);
  }

  /** What the granted writers add to the instructions (a vault's rules), then what the grants without a writer add. */
  async promptSections(): Promise<string[]> {
    const sections = await Promise.all(this.writers.map((writer) => writer.promptSections?.(this.task) ?? []));

    return [...sections.flat(), ...schedulePromptSections(this.context.agent)];
  }

  // One writer after the other: each may read what the one before wrote.
  private async commitWriters(target: WriterTarget): Promise<string[]> {
    const ids: string[] = [];

    for (const writer of this.writers) {
      const receipt = await commitStep(target.deps.db, target.rootRunId, target.runId, writer.integration, writer.commitDraft?.() ?? null, async tx => {
        const outputs = await writer.commit({ ...target, deps: { ...target.deps, db: tx } });
        await addRunOutputs(tx, target.runId, outputs);
        return { outputs, settlement: writer.settlement?.() ?? null };
      });
      ids.push(...receipt.outputs);
      this.committedSettlements.set(writer.integration, receipt.settlement);
    }

    return ids;
  }

  // A Demonstration run gets its task-scoped browser boundary, with the writer's capture so screenshots are masked.
  private demonstrationScoped(tools: ToolDefinition<any>[], access: OutsideAccessContext): ToolDefinition<any>[] {
    const { deps } = this.context;
    const guideWriter = this.writers.find((writer): writer is DemonstrationWriter => writer instanceof DemonstrationWriter);

    if (!guideWriter) {
      return tools;
    }

    return demonstrationTools(tools, this.task.body ?? "", guideWriter.capture, access.owner, deps.browser?.client ?? null);
  }

  private readingGroups(run: ActionAgentRun): ToolGroup[] {
    const { deps, agent } = this.context;
    const { access } = run;

    return [
      { source: EVERY_AGENT, tools: createAgentDocTools(deps, agent.id, runRef(this.session.runId), this.input.docsRoot, !this.readsAreNoUse()) },
      { source: grantSource(agent, READ_REPOS_INTEGRATION), tools: this.input.repos.tools },
      { source: EVERY_AGENT, tools: [...this.catalogTools(), ...this.pbiTools(), ...createReadRefTools(deps.db, deps.vaultRoot, run)] },
      { source: grantSource(agent, CONFLUENCE_INTEGRATION), tools: createConfluenceTools(deps, agent, access) },
      { source: grantSource(agent, READ_CODE_RULES_INTEGRATION), tools: this.grantedBuiltIn(READ_CODE_RULES_INTEGRATION, readCodeRulesAction, this.docsActionContext(run)) },
      { source: grantSource(agent, READ_TEST_SUITE_INTEGRATION), tools: this.grantedBuiltIn(READ_TEST_SUITE_INTEGRATION, readTestSuiteAction, this.docsActionContext(run)) },
      ...sqlGroups(deps, agent, access),
      { source: grantSource(agent, GOOGLE_DRIVE_INTEGRATION), tools: createGoogleDriveTools(deps, agent, access) },
      { source: grantSource(agent, GITHUB_READ_INTEGRATION), tools: createGitHubReadTools(deps, agent, access) },
      { source: grantSource(agent, GITHUB_WRITE_INTEGRATION), tools: createGitHubWriteTools(deps, agent, access, this.gitHub) },
      { source: READ_AZURE_SOURCE, tools: createAzureTools(deps, agent, access) },
      ...mongoGroups(deps, agent, access),
      { source: grantSource(agent, DEVHUB_INTEGRATION), tools: this.demonstrationScoped(createDevHubTools(deps, agent, access), access) },
      { source: grantSource(agent, BROWSER_INTEGRATION), tools: this.demonstrationScoped(createBrowserToolset(deps, agent, access), access) },
      { source: grantSource(agent, sandboxGrantOf(agent) ?? "sandbox"), tools: createSandboxTools(deps, agent, access, this.input.repos, createAttachmentSource(deps.db, { pbiId: this.task.pbiId, itemId: this.task.id })) },
      { source: grantSource(agent, ADO_INTEGRATION), tools: createAdoTools(deps, agent, access) },
      { source: grantSource(agent, SCHEDULE_INTEGRATION), tools: createScheduleReadTools(agent, this.scheduleActionContext(run)) },
      { source: EVERY_AGENT, tools: createFetchDocumentTools(this.webDocuments, this.webPages) },
      { source: grantSource(agent, POWERLOOM_WEB_INTEGRATION), tools: [...createReadWebPageTools(agent, this.webPages), ...createWebSearchTools(deps, agent, access)] },
      { source: grantSource(agent, COORDINATOR_TOOLS_INTEGRATION), tools: createCoordinatorTools(agent, () => this.coordinatorSources()) },
      { source: CUSTOM_ACTIONS_SOURCE, tools: this.userActionTools(run, readsWithoutAsking) },
    ];
  }

  // A built-in action as the run's tool, when the agent's Config grants it.
  private grantedBuiltIn<I>(integration: string, action: Action<I, unknown>, context: ActionContext): ToolDefinition<any>[] {
    return this.context.agent.capabilities.integrations?.[integration] === true ? [actionToolOf(action, context)] : [];
  }

  // The run's action calls in the vault whose docs it reads: the docs vault, unless the task works on another vault.
  private docsActionContext(run: ActionAgentRun): ActionContext {
    const { deps } = this.context;

    return runActionContext(deps, run, basename(this.input.docsRoot ?? deps.docsRoot));
  }

  // The schedule's actions plan the vault of the run's task.
  private scheduleActionContext(run: ActionAgentRun): ActionContext {
    return runActionContext(this.context.deps, run, this.task.vault);
  }

  private schedulePlanTools(run: ActionAgentRun): ToolDefinition<any>[] {
    const root = this.session.commitRootRunId ?? this.session.runId;

    return createSchedulePlanTools(this.context.agent, this.scheduleActionContext(run), () => this.writeEstimate(this.session.runId, root));
  }

  // The granted user actions of the ones wanted, as the run calls them.
  private userActionTools(run: ActionAgentRun, isWanted: (action: UserAction) => boolean): ToolDefinition<any>[] {
    const { deps, agent } = this.context;
    const context = runUserActionContext(deps, run, this.actionApprover);
    const logging = { log: deps.accessLog, access: run.access };

    return grantedActionTools(deps.config, agent, this.task.vault, this.userActions.filter(isWanted), context, logging);
  }

  // An agent session's answer is read-only work, and its task row is never written: nothing there writes or asks a person.
  private writingActionTools(run: ActionAgentRun): ToolDefinition<any>[] {
    return this.input.isAgentSession ? [] : this.userActionTools(run, (action) => !readsWithoutAsking(action));
  }

  // What execution_budget reads, built only for an agent its Config grants it: the agent's and the shared daily budgets over
  // the usage store and the runner's reservations, the run's use of the limits it is held to, and the runner's slots.
  private coordinatorSources(): CoordinatorSources {
    const { deps, agent, global } = this.context;

    return { guard: dailyGuard(deps, agent, global), agentId: agent.id, use: () => this.use(), slots: deps.agentSessionSlots ?? undefined };
  }

  // The vault's catalog of enabled repos: what open_repo can add, and what refinement names in its repos.
  private catalogTools(): ToolDefinition<any>[] {
    return [listReposTool(this.context.deps.db, this.task.vault)];
  }

  private pbiTools(): ToolDefinition<any>[] {
    return this.task.pbiId === null ? [] : [createAttachmentTool(this.context.deps.db, this.task.pbiId)];
  }

  private writingGroups(log: ReadLog, run: ActionAgentRun): ToolGroup[] {
    const { deps, agent } = this.context;
    const assignable = this.flowWorkers?.creatableKinds() ?? assignableTypesOf(this.task, agent.canAssign);
    const hasCreateTask = assignable.length > 0;
    const flow = flowMarkersOf(this.task);
    const loopGuard: LoopGuard = (kind, earlierKinds) => loopRefusalOf(deps.db, flow, kind, earlierKinds);
    const workerGuard = this.flowWorkers ?? undefined;
    const joinGuard: JoinGuard = (kind) => joinedOpenTaskOf(deps.db, flow, kind);
    const actionContext = this.docsActionContext(run);

    const shared = [
      { source: EVERY_AGENT, tools: [createHandOffTool(assignable, this.tasks, this.guard, log, this.limits, loopGuard, workerGuard, joinGuard, (task, earlier) => this.handOffProblem(task, earlier), this.refusedChoices)] },
      { source: HAND_ON_SOURCE, tools: hasCreateTask ? [stagedActionToolOf(createTaskAction, actionContext, stagedTaskCreation(assignable, this.tasks, this.guard, log, this.limits, loopGuard, workerGuard, joinGuard, (task) => this.documentCheck.problemOfTask(task, log)))] : [] },
      { source: AGENT_SESSION_SOURCE, tools: this.sessions ? createSessionTools(this.sessions.calls, this.sessions.workers) : [] },
      { source: EVERY_AGENT, tools: createWebDocumentTools(deps.db, deps.powerloomUrl, this.webDocuments) },
      { source: EVERY_AGENT, tools: [actionToolOf(proposeFactAction, actionContext)] },
      { source: EVERY_AGENT, tools: [actionToolOf(reportFailureAction, actionContext)] },
      { source: EVERY_AGENT, tools: this.captureTools(actionContext) },
      { source: grantSource(agent, ESTIMATE_INTEGRATION), tools: createEstimateTools(this.estimate) },
      { source: grantSource(agent, SCHEDULE_INTEGRATION), tools: this.schedulePlanTools(run) },
      { source: grantSource(agent, REPORT_BUGS_INTEGRATION), tools: this.grantedBuiltIn(REPORT_BUGS_INTEGRATION, reportBugAction, actionContext) },
      { source: grantSource(agent, REPLY_TO_MAIL_INTEGRATION), tools: this.grantedBuiltIn(REPLY_TO_MAIL_INTEGRATION, replyToMailAction, actionContext) },
      { source: grantSource(agent, WRITE_TEST_SUITE_INTEGRATION), tools: testSuiteWriteTools(agent, actionContext, this.input.isAgentSession === true) },
      { source: grantSource(agent, COORDINATOR_TOOLS_INTEGRATION), tools: createCoordinationRecordTools(agent, () => ({ powerloomUrl: deps.powerloomUrl, runId: this.session.runId })) },
      { source: grantSource(agent, COORDINATOR_REVIEWS_INTEGRATION), tools: this.input.isAgentSession ? [] : createCoordinatorReviewTools(agent, () => coordinatorReviewSourcesOf(deps, run, this.task, this.session.runId, this.flowWorkers)) },
      { source: AUTO_COORDINATION_SOURCE, tools: this.autoCoordination ? [createResolveItemTool(this.autoCoordination.target)] : [] },
      { source: CUSTOM_ACTIONS_SOURCE, tools: this.writingActionTools(run) },
    ];
    // A writer's tool with a shared tool's name gives way to it.
    const own = this.writers.map((writer) => ({ source: grantSource(agent, writer.integration), tools: ownTools(this.writerTools(writer, log, actionContext), toolsOf(shared)) }));

    return [{ source: SKILLS_SOURCE, tools: this.skillTools(actionContext) }, ...shared, ...own, { source: EVERY_AGENT, tools: [this.resultTool(log)] }];
  }

  // A draft is saved under the task's PBI, so a task without one gets no tool for it.
  private captureTools(context: ActionContext): ToolDefinition<any>[] {
    const { captureRules } = this.context.deps;

    return captureRules && this.task.pbiId !== null ? [stagedActionToolOf(captureDraftAction, context, stagedVaultCapture(this.captures, captureRules))] : [];
  }

  // A vault review reads notes to review them: that is no use of them, or no note would ever be stale.
  private readsAreNoUse(): boolean {
    return this.writers.some((writer) => writer.readsAreNoUse === true);
  }

  // A run without a skill to load gets no tool for it.
  private skillTools(context: ActionContext): ToolDefinition<any>[] {
    return this.context.skills.skills.length === 0 ? [] : [actionToolOf(getSkillAction, context)];
  }

  // The writer's own tools, then the actions its grant also gives.
  private writerTools(writer: RunWriter, log: ReadLog, context: ActionContext): ToolDefinition<any>[] {
    const actions = (writer.actions ?? []).map((action) => actionToolOf(action, context));

    return [...writer.tools(log, { estimate: this.estimate, tasks: this.tasks }), ...actions, ...(writer.actionTools?.(context) ?? [])];
  }

  // A refinement of a task without a PBI has no write_refinement to hold it to the estimate, so write_result does.
  private resultTool(log: ReadLog): ToolDefinition<any> {
    const tool = createResultTool(this.result, log, this.tasks, () => this.completionProblem(), (ids) => closedItemsOf(this.context.deps.db, ids), this.resultFormat(), (text) => this.documentCheck.problemIn(text, log));

    return this.isTaskRefinement() ? withEstimateFirst(tool, this.estimate) : tool;
  }

  private isTaskRefinement(): boolean {
    return this.task.kind === "refinement" && this.task.pbiId === null;
  }

  private resultFormat(): ResultFormat | null {
    return this.writers.find((writer) => writer.resultFormat)?.resultFormat ?? resultFormatOf(this.context.agent);
  }

  // A run that asked something, awaits an approval or called a worker is settled as a wait (decideSettlement), whatever its writers lack:
  // refusing complete for a missing output there would contradict the settlement.
  private settlesAsWait(): boolean {
    const hasAsked = this.tasks.some((task) => task.handoff?.intent === "ask");

    return hasAsked || this.approvalWaits().length > 0 || this.actionApprovalWaits().length > 0 || (this.flowWorkers?.callsWorker(this.tasks) ?? false);
  }

  /** True when the run has its result. One the agent never wrote with write_result is taken from the writer whose own output already states it (a saved research result), so a task that steers the agent off write_result doesn't fail a finished run. */
  hasResultAtEnd(): boolean {
    if (!this.result.isWritten) {
      this.adoptWriterResult();
    }

    return this.result.isWritten;
  }

  private adoptWriterResult(): void {
    const implied = this.writers.map((writer) => writer.impliedResult?.() ?? null).find((result) => result !== null);

    if (implied) {
      this.result.record(implied);
    }
  }

  private completionProblem(): string | null {
    if (this.settlesAsWait()) {
      return null;
    }

    return this.writers.map((writer) => writer.completionProblem?.() ?? null).find((problem) => problem !== null) ?? null;
  }
}

// What the run's hand_off calls became: each hand-off's intent and the item written for it.
function handoffsOf(tasks: CreatedTask[], taskIds: string[]): RunHandoff[] {
  return tasks.flatMap((task, index) => (task.handoff && taskIds[index] ? [{ intent: task.handoff.intent, toItemId: taskIds[index] }] : []));
}

// The implementation agent's one grant gives two writers, by the task's type: a plan's build (GSD), or a review's fix task (no plan).
function implementationWriterOf(context: TaskContext, task: ItemRow): RunWriter {
  return task.kind === FIX_TASK_TYPE ? new FixWriter(context) : new ImplementationWriter(context);
}

// The output tools the agent's Config grants, by integration key. A refinement of a task without a PBI has no PBI
// refinement to write: write_result is its output, and the next node reads it by hand-off.
export function grantedWriters(context: TaskContext, task: ItemRow): RunWriter[] {
  const integrations = context.agent.capabilities.integrations ?? {};

  return [
    ...(integrations[RESEARCH_RESULT_INTEGRATION] === true ? [new ResearchResultWriter()] : []),
    ...(integrations[WRITE_NOTES_INTEGRATION] === true ? [new TechWriterWriter(context.deps)] : []),
    ...(integrations[VAULT_REVIEW_INTEGRATION] === true ? [new VaultReviewWriter(context)] : []),
    ...(integrations[WRITE_PLAN_INTEGRATION] === true ? [new PlanWriter(context)] : []),
    ...(integrations[WRITE_IMPLEMENTATION_INTEGRATION] === true ? [implementationWriterOf(context, task)] : []),
    ...(integrations[WRITE_REFINEMENT_INTEGRATION] === true && task.pbiId !== null ? [new RefinementWriter(context)] : []),
    ...(integrations[BETTER_REVIEW_INTEGRATION] === true ? [new BetterReviewWriter(context)] : []),
    ...(integrations[AUTOTEST_INTEGRATION] === true ? [new AutotestWriter(context)] : []),
    ...(integrations[DEMONSTRATION_INTEGRATION] === true ? [new DemonstrationWriter(context)] : []),
    ...(integrations[INSPECTION_REPORT_INTEGRATION] === true ? [new InspectionWriter()] : []),
  ];
}
