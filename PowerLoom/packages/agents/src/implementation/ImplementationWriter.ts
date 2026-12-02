import { latestPlanOf } from "@powerloom/core";
import { planModeLevelOf, type BuildContent, type localItem } from "@powerloom/db";
import type { ToolDefinition, ToolPolicy, ToolPolicyCall, ToolPolicyDecision } from "@agenttools/runtime";
import type { ReadLog } from "../evidence/ReadLog";
import type { TaskContext } from "../models/TaskContext";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import { USER } from "../taskCreation/taskTargets";
import { owedHandoffOutput } from "../generic/requiredHandoffs";
import type { RunWriter } from "../toolset/models/RunWriter";
import type { SharedRunState } from "../toolset/models/SharedRunState";
import type { WriterSettlement } from "../toolset/models/WriterSettlement";
import type { WriterTarget } from "../toolset/models/WriterTarget";
import type { WriterRunContext } from "../toolset/models/WriterRunContext";
import type { WriterWorkspace } from "../toolset/models/WriterWorkspace";
import { askBaseBranch } from "../work/askBaseBranch";
import { loadWorkTarget, workOwnerOf } from "../work/loadWorkTarget";
import { workStopRefusal } from "../work/workStop";
import { settlementBlocker } from "./buildGate";
import { commitRunOutputs } from "../outputs/commitRunOutputs";
import { askedQuestionsOf } from "./askedQuestions";
import { buildOutputs, holdReason } from "./commitBuild";
import { implementationBlock } from "./implementationBlock";
import { handOverRefusal } from "./handOverRefusal";
import { PLANNING_TASK_TYPE } from "./planningTaskType";
import { reviewWithoutPbiProblem } from "./reviewStep";
import { createImplementationTools } from "./implementationTools";
import { implementationModePolicy } from "./implementationModePolicy";
import { implementationPolicy } from "./implementationPolicy";
import { IMPLEMENTATION_STOP } from "./implementationStop";
import type { BuildDraft } from "./models/BuildDraft";
import type { BuildSource } from "./models/BuildSource";
import type { BuildTarget } from "./models/BuildTarget";
import type { HandOver } from "./models/HandOver";
import type { ImplementationHandoffs } from "./models/ImplementationHandoffs";
import type { PreparedImplementation } from "./models/PreparedImplementation";
import type { ReviewOutcome } from "./models/ReviewOutcome";
import { prepareImplementation } from "./prepareImplementation";
import { inspectorFor } from "../planning/inspectorFor";
import { WorktreeBuildSource } from "./WorktreeBuildSource";
import { runCommitFilesFor } from "./runCommitFilesFor";
import { askHandOverCommit } from "../sandbox/handOverCommit";

type ItemRow = typeof localItem.$inferSelect;

export const WRITE_IMPLEMENTATION_INTEGRATION = "writeImplementation";
const NO_PLAN_YET = "The implementation can't start: the work has no plan to build yet. Run a Plan task on it and have a person review it, then Continue.";
const PERSON_HAND_OVER = "the hand-over (hand_off to a person, intent review: review the branch, push it, open the pull request)";
const NO_PLAN_SUBJECT = "The implementation can't start: it builds the approved plan of a PBI or of a task, and this task has neither. Create it on a PBI that has a reviewed plan, then Continue.";

// The implementation agent's output (wave 3, user decisions 2026-10-28/29): the review outcome first; an approved plan is
// executed by GSD on the work's branch (a PBI's or a task's) in the run's worktree, write_implementation stores what was
// built, and the run hands the branch over as its approval says (handOverOf): to a person who reviews it, pushes it and
// opens the pull request, or to the next agent step (the agent never pushes). Changes go back to planning; a review that
// never approved stops the task for a person.
export class ImplementationWriter implements RunWriter {
  readonly integration = WRITE_IMPLEMENTATION_INTEGRATION;
  commitDraft(): unknown { return this.draft; }

  private readonly draft: BuildDraft = { build: null };
  private prepared: Promise<PreparedImplementation> | null = null;
  private outcome: ReviewOutcome | null = null;
  private handOver: HandOver | null = null;
  private handoffs: ImplementationHandoffs = { hasPlanning: false, handOverId: null, continuedTo: new Map() };
  private tasks: readonly CreatedTask[] = [];
  private baseQuestionId: string | null = null;
  private task: ItemRow | null = null;

  constructor(
    private readonly context: TaskContext,
    private readonly sourceAt: (worktree: string) => BuildSource = (worktree) => new WorktreeBuildSource(worktree, inspectorFor(context.deps), runCommitFilesFor(context.deps, worktree)),
    private readonly prepareFor: (task: ItemRow) => Promise<PreparedImplementation> = (task) => prepareFromDb(context, task),
  ) {}

  // The task builds the stored plan of a PBI or of the task it came from: one with neither (made on the Tasks page without a PBI),
  // or whose work has no plan yet, is blocked with that before a run starts. Whether the plan was reviewed is the run's own check.
  async inputProblem(task: ItemRow): Promise<string | null> {
    if (task.pbiId === null && task.parentId === null) {
      return NO_PLAN_SUBJECT;
    }

    const reviewProblem = reviewWithoutPbiProblem(task);

    if (reviewProblem) {
      return reviewProblem;
    }

    const plan = await latestPlanOf(this.context.deps.db, await workOwnerOf(this.context.deps.db, task));

    return plan ? null : NO_PLAN_YET;
  }

  tools(log: ReadLog, shared: SharedRunState): ToolDefinition<any>[] {
    this.tasks = shared.tasks;

    return createImplementationTools(this.draft, () => this.buildTarget(), (summary) => this.askHandOverCommit(summary));
  }

  async contextBlocks(task: ItemRow, run?: WriterRunContext): Promise<string[]> {
    const prepared = await this.prepare(task);

    this.baseQuestionId = run && prepared.hold?.kind === "base-question" ? await askBaseBranch(this.context.deps, task, run.runId, prepared.hold.reason) : null;

    return [implementationBlock(prepared)];
  }

  // Only an approved plan gets the worktree, so a run that hands back or stops can't touch the code.
  async workspace(task: ItemRow): Promise<WriterWorkspace | null> {
    const { workspace, mode } = await this.prepare(task);

    if (!workspace) {
      return null;
    }

    const modePolicy = implementationModePolicy(planModeLevelOf(mode));

    return { workspace, toolPolicy: async (call) => workStopRefusal(call, this.tasks, IMPLEMENTATION_STOP) ?? await chained(implementationPolicy, modePolicy, call) };
  }

  handOffProblem(task: CreatedTask, earlier: readonly CreatedTask[]): string | null {
    return this.outcome?.kind === "approved" && this.handOver ? handOverRefusal(this.handOver, task, earlier) : null;
  }

  async commit(target: WriterTarget): Promise<string[]> {
    this.handoffs = implementationHandoffs(target, this.handOver?.handedOn ?? new Map());

    if (!this.draft.build) {
      return [];
    }

    const takingId = this.takingItemId();
    const content = withHandOverItem(await this.withBranchAsTaken(this.draft.build.content), takingId);
    const note = takingId ? { taskId: takingId, isHeld: takingId === this.handoffs.handOverId } : null;

    await commitRunOutputs(target.deps.powerloomUrl, target.runId, { rootRunId: target.rootRunId, stepKey: "build" }, buildOutputs(await workOwnerOf(target.deps.db, target.task), { content, inspect: this.draft.build.inspect }, note));
    await this.holdHandOverWorktree(target, content);

    return [];
  }

  // Approved: the build and its hand-over, blocked when no plan got done or a configured build never passed (pilot runs
  // 4464-4486 closed unbuilt hand-overs as done); changes: the planning task; never approved: blocked for a person.
  settlement(): WriterSettlement | null {
    if (this.baseQuestionId) {
      return { kind: "waits", ids: [this.baseQuestionId], reason: "It waits for the hot-fix's base branch" };
    }

    if (this.outcome?.kind === "blocked") {
      return { kind: "blocked", reason: this.outcome.reason };
    }

    if (this.outcome?.kind === "unclear") {
      return null;
    }

    if (this.outcome?.kind === "replan") {
      return this.handoffs.hasPlanning ? null : { kind: "missing", output: `the planning task (hand_off to ${PLANNING_TASK_TYPE}, intent continue, with the review's changes)` };
    }

    return this.outcome ? this.approvedSettlement() : null;
  }

  private approvedSettlement(): WriterSettlement | null {
    if (!this.draft.build) {
      return { kind: "missing", output: "the implementation (write_implementation)" };
    }

    const blocker = settlementBlocker(this.draft.build.content);

    if (blocker) {
      return { kind: "blocked", reason: blocker };
    }

    const missing = this.missingHandOver();

    return missing ? { kind: "missing", output: missing } : null;
  }

  private missingHandOver(): string | null {
    if (this.handOver?.toPerson && !this.handoffs.handOverId) {
      return PERSON_HAND_OVER;
    }

    const owed = this.handOver?.nextSteps.find((kind) => !this.handoffs.continuedTo.has(kind));

    return owed ? owedHandoffOutput(owed) : null;
  }

  // The item the stored build names as its hand-over: the person's task, else the first next step's.
  private takingItemId(): string | null {
    const [nextStep] = this.handOver?.nextSteps ?? [];

    return this.handoffs.handOverId ?? this.handoffs.continuedTo.get(nextStep) ?? null;
  }

  // The hand-over task gets the branch and the pull request, and the worktree is held until that task closes (user
  // decision 2026-10-29). A hold that fails doesn't undo the stored build: nothing removes a branch's worktree today.
  private async holdHandOverWorktree(target: WriterTarget, content: BuildContent): Promise<void> {
    const handOverId = this.handoffs.handOverId;

    if (!handOverId) {
      return;
    }

    try {
      await target.deps.repoCache.holdWorktree(content.worktree, holdReason(handOverId));
    } catch (error) {
      console.error(`holding worktree ${content.worktree} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private prepare(task: ItemRow): Promise<PreparedImplementation> {
    this.prepared ??= this.prepareRun(task);

    return this.prepared;
  }

  private async prepareRun(task: ItemRow): Promise<PreparedImplementation> {
    const prepared = await this.prepareFor(task);

    this.task = task;
    this.outcome = prepared.outcome;
    this.handOver = prepared.handOver;

    return prepared;
  }

  private async buildTarget(): Promise<BuildTarget | null> {
    const worktree = this.context.deps.runWorktree?.current;
    const prepared = this.prepared ? await this.prepared : null;

    const task = this.task;

    if (!worktree || !task || prepared?.outcome.kind !== "approved" || !prepared.workspace) {
      return null;
    }

    const { workspace, commands, outcome, handOver, rulesProblem, mode, plans } = prepared;
    const place = { repo: workspace.repo.name, branch: workspace.branch, baseBranch: workspace.baseBranch, worktree: worktree.path, planVersion: outcome.planVersion, commands, rulesProblem, plan: { mode: mode ?? undefined, plans: plans ?? [] } };
    const askedQuestions = () => askedQuestionsOf(this.context.deps.db, task.id, this.tasks);

    return { source: this.sourceAt(worktree.path), place, buildLog: this.context.deps.runBuildLog ?? { runs: [], restores: [] }, handOver, askedQuestions };
  }

  // Only a run that builds an approved plan hands over a commit; it is named on the run's slot, which exists before the worktree opens.
  private async askHandOverCommit(summary: string): Promise<string | null> {
    const prepared = this.prepared ? await this.prepared : null;

    if (!this.task || prepared?.outcome.kind !== "approved") {
      return null;
    }

    return askHandOverCommit(this.context.deps.runWorktree, await workOwnerOf(this.context.deps.db, this.task), summary);
  }

  // By the time the run's outputs are written its branch is back in the shared clone with its commits folded into the hand-over commit (KI-023):
  // the stored build names that commit and head, not the checkpoints write_implementation saw. A branch that can't be read keeps what was saved.
  private async withBranchAsTaken(content: BuildContent): Promise<BuildContent> {
    try {
      const source = this.sourceAt(content.worktree);

      return { ...content, commits: await source.commits(content.baseBranch), headSha: await source.head() };
    } catch (error) {
      console.warn(`the commits of ${content.branch} were not read again after the run: ${error instanceof Error ? error.message : String(error)}`);

      return content;
    }
  }
}

// The shared policy first; the mode's only for a call it allowed.
async function chained(first: ToolPolicy, second: ToolPolicy, call: ToolPolicyCall): Promise<ToolPolicyDecision> {
  const decision = await first(call);

  return decision.allow ? second(call) : decision;
}

async function prepareFromDb(context: TaskContext, task: ItemRow): Promise<PreparedImplementation> {
  return prepareImplementation(context.deps, task, await loadWorkTarget(context.deps, task), context.agent);
}

// The run's planning task (the changes handed back), its person's hand-over task, and the tasks it and earlier runs handed the work on to.
function implementationHandoffs(target: WriterTarget, handedOn: ReadonlyMap<string, string>): ImplementationHandoffs {
  const continued = target.tasks.flatMap((task, index) => (task.handoff?.intent === "continue" ? [[task.assignee, target.taskIds[index]] as const] : []));

  const handOverIndex = target.tasks.findIndex((task) => task.assignee === USER && task.handoff?.intent === "review");

  return {
    hasPlanning: target.tasks.some((task) => task.assignee === PLANNING_TASK_TYPE && task.handoff?.intent === "continue"),
    handOverId: handOverIndex < 0 ? null : target.taskIds[handOverIndex],
    continuedTo: new Map([...handedOn, ...continued]),
  };
}

function withHandOverItem(content: BuildContent, itemId: string | null): BuildContent {
  return { ...content, handOver: { ...content.handOver, itemId } };
}
