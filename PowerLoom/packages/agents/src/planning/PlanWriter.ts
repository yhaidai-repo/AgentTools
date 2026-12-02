import { join } from "node:path";
import { DEFAULT_RUN_CONFIG, buildCommandsOf, latestPlanOf, readRepoCommandSettings, repoSetupOf, runConfigOf, type RunConfig } from "@powerloom/core";
import type { BuildCommands, PlanContent, localItem } from "@powerloom/db";
import type { GsdSeed, ToolDefinition, ToolPolicyCall, ToolPolicyDecision } from "@agenttools/runtime";
import { loadRunCodeRules, plannedFilesOf } from "../codeRules/runCodeRules";
import type { ReadLog } from "../evidence/ReadLog";
import { repoCommands } from "../implementation/prepareImplementation";
import type { TaskContext } from "../models/TaskContext";
import type { CatalogRepoRef } from "../repos/agentRepos";
import { runConfigBlock } from "../runConfig/runConfigBlock";
import { isApprovalReview } from "../taskCreation/isApprovalReview";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import type { RunWriter } from "../toolset/models/RunWriter";
import type { SharedRunState } from "../toolset/models/SharedRunState";
import type { WriterSettlement } from "../toolset/models/WriterSettlement";
import type { WriterTarget } from "../toolset/models/WriterTarget";
import type { WriterRunContext } from "../toolset/models/WriterRunContext";
import type { WriterWorkspace } from "../toolset/models/WriterWorkspace";
import { askBaseBranch } from "../work/askBaseBranch";
import { workBaseBranch } from "../work/repoBaseBranch";
import type { WorkHold } from "../work/models/WorkHold";
import { loadWorkTarget, workOwnerOf } from "../work/loadWorkTarget";
import { workRepo } from "../work/workRepo";
import { workContentHash, workHold, workSubject, workVault } from "../work/workTarget";
import { commitRunOutputs } from "../outputs/commitRunOutputs";
import { workStopRefusal } from "../work/workStop";
import { IMPLEMENT_TASK_TYPE, planOutputs } from "./commitPlan";
import { loadEarlierPlanning } from "./earlierPlanning";
import type { EarlierPlanning } from "./models/EarlierPlanning";
import type { PlanDraft } from "./models/PlanDraft";
import type { PlanningFolder } from "./models/PlanningFolder";
import type { PlanningOutcome } from "./models/PlanningOutcome";
import type { PreparedPlanning } from "./models/PreparedPlanning";
import { buildPlanContext } from "./planMessage";
import { checkoutFacts, coverageNotes } from "./planCoverage";
import { createPlanTools } from "./planTools";
import { planModeRefusal } from "./planModePolicy";
import { planningDocsOnly } from "./planningDocsOnly";
import { planningShellRefusal } from "./planningShellRefusal";
import { PLANNING_STOP } from "./planningStop";
import { repoCommandsBlock } from "./repoCommandsBlock";
import { planningSeed } from "./planningSeed";
import { workWorkspace, workspaceBlock } from "./planningWorkspace";
import { inspectorFor } from "./inspectorFor";
import { WorktreePlanningFolder } from "./WorktreePlanningFolder";

type ItemRow = typeof localItem.$inferSelect;

export const WRITE_PLAN_INTEGRATION = "writePlan";

const NO_COMMANDS: BuildCommands = { build: null, test: null };

// The planning agent's output (user decisions 2026-10-28/29, replacing design): GSD discusses and plans in the work's
// worktree (a PBI's or a task's), write_plan stores the plan it left in .planning/, and the run hands the plan to a person
// for review and the implementation task on behind that review's gate. Without a plan, only its questions (hand_off,
// intent ask) hold the task open. The task's run config (user, 2026-11-07) decides what the run owes: the review only
// with approval ask, the implementation task unless a run config that lists the calls leaves it out of mustHandOff
// (a flow node without a required call to implementation, user 2026-11-08), and ungated with approval auto; the writer
// doesn't check whether a flow is involved.
export class PlanWriter implements RunWriter {
  readonly integration = WRITE_PLAN_INTEGRATION;
  commitDraft(): unknown { return this.draft; }

  private readonly draft: PlanDraft = { plan: null };
  private readonly modeRefusal = planModeRefusal(() => this.draft.mode);
  private prepared: Promise<PreparedPlanning> | null = null;
  private outcome: PlanningOutcome = { hasAsked: false, hasReview: false, hasImplementation: false };
  private config: RunConfig = DEFAULT_RUN_CONFIG;
  private hasEarlierPlan = false;
  private tasks: readonly CreatedTask[] = [];
  private baseQuestionId: string | null = null;
  private hold: WorkHold | null = null;

  constructor(private readonly context: TaskContext, private readonly folderAt: (worktree: string) => PlanningFolder = (worktree) => new WorktreePlanningFolder(worktree, inspectorFor(context.deps))) {}

  tools(log: ReadLog, shared: SharedRunState): ToolDefinition<any>[] {
    this.tasks = shared.tasks;

    return createPlanTools(this.draft, () => this.runFolder(), (content) => this.coverageNotes(content));
  }

  async contextBlocks(task: ItemRow, run?: WriterRunContext): Promise<string[]> {
    const { context, workspace, hold, subject, repo, commands } = await this.prepare(task);

    this.hold = hold;
    this.baseQuestionId = run && hold?.kind === "base-question" ? await askBaseBranch(this.context.deps, task, run.runId, hold.reason) : null;

    return [context, workspaceBlock(workspace, subject, hold, this.baseQuestionId), repoCommandsBlock(repo?.name ?? null, commands), runConfigBlock(this.config)];
  }

  async workspace(task: ItemRow): Promise<WriterWorkspace | null> {
    const { workspace } = await this.prepare(task);

    return workspace ? { workspace, toolPolicy: (call) => this.policy(call) } : null;
  }

  async commit(target: WriterTarget): Promise<string[]> {
    const implementationIds = target.tasks.flatMap((task, index) => (task.assignee === IMPLEMENT_TASK_TYPE ? [target.taskIds[index]] : []));

    this.config = runConfigOf(target.task.data);

    const earlier = this.draft.plan ? null : await this.loadEarlier(target);

    this.hasEarlierPlan = earlier !== null;
    this.outcome = handoffOutcome(target, this.config, earlier);

    const plan = this.draft.plan ? { owner: await workOwnerOf(target.deps.db, target.task), ...this.draft.plan, contentHash: await this.contentHash() } : null;
    const outputs = planOutputs(plan, implementationIds);

    if (outputs.length > 0) {
      await commitRunOutputs(target.deps.powerloomUrl, target.runId, { rootRunId: target.rootRunId, stepKey: "plan" }, outputs);
    }

    return [];
  }

  // A plan goes to review (approval ask) and, when the run creates the next step, to implementation behind that review;
  // without a plan, the questions that stop it hold the task. A re-run that plans nothing new stands on the plan an
  // earlier run of this task stored, and doesn't owe what that run already handed off.
  settlement(): WriterSettlement | null {
    if (this.baseQuestionId) {
      return { kind: "waits", ids: [this.baseQuestionId], reason: "It waits for the hot-fix's base branch" };
    }

    if (this.hold?.kind === "pull-request") {
      return { kind: "blocked", reason: this.hold.reason };
    }

    if (!this.draft.plan && !this.hasEarlierPlan) {
      return this.outcome.hasAsked ? null : { kind: "missing", output: "a plan (write_plan) or the questions that stop it (hand_off to a person, intent ask)" };
    }

    if (this.config.approval === "ask" && !this.outcome.hasReview) {
      return { kind: "missing", output: "the plan review (hand_off to a person, intent review, gate approve)" };
    }

    if (!this.owesImplementation() || this.outcome.hasImplementation) {
      return null;
    }

    return { kind: "missing", output: `the implementation task (hand_off to ${IMPLEMENT_TASK_TYPE}, intent continue${this.config.approval === "ask" ? ", depends_on the review" : ""})` };
  }

  // Without calls of its own the run creates the implementation task (today's plan); with them, only a required call to it.
  private owesImplementation(): boolean {
    return this.config.createTasks === null || this.config.mustHandOff.includes(IMPLEMENT_TASK_TYPE);
  }

  private async loadEarlier(target: WriterTarget): Promise<EarlierPlanning | null> {
    const { db } = target.deps;

    return loadEarlierPlanning(db, target.task, await workOwnerOf(db, target.task));
  }

  // The work's content as the run planned from it; null for a writer that never prepared (nothing was planned from it).
  private async contentHash(): Promise<string | null> {
    return this.prepared ? (await this.prepared).contentHash : null;
  }

  private prepare(task: ItemRow): Promise<PreparedPlanning> {
    this.prepared ??= this.preparePlanning(task);

    return this.prepared;
  }

  private async preparePlanning(task: ItemRow): Promise<PreparedPlanning> {
    this.config = runConfigOf(task.data);

    const { deps } = this.context;
    const target = await loadWorkTarget(deps, task);
    const context = await buildPlanContext(deps.db, deps.vaultRoot, task, target);

    const repo = await workRepo(deps.db, target, task);
    const vault = workVault(target);
    const commands = repo ? repoCommands(await readRepoCommandSettings(deps.db, vault), repo) : NO_COMMANDS;
    const hold = repo ? workHold(target, repo.catalogName ?? repo.name) : null;
    const workspace = repo && !hold ? workWorkspace(repo, target, await this.seedOf(task, repo, context, commands), await workBaseBranch(deps, target, repo)) : null;

    return { context, workspace, hold, contentHash: workContentHash(target), subject: workSubject(target), repo, vault, commands };
  }

  // An earlier plan of the work says which files the rules are matched to; a first plan gets them all.
  private async seedOf(task: ItemRow, repo: CatalogRepoRef, context: string, commands: BuildCommands): Promise<GsdSeed> {
    const { deps, agent } = this.context;
    const earlier = await latestPlanOf(deps.db, await workOwnerOf(deps.db, task));
    const codeRules = await loadRunCodeRules(deps, agent, repo, plannedFilesOf(earlier));

    return planningSeed(context, commands, agent.model.provider, codeRules);
  }

  // What the configured commands of the plan's repo leave out of the plan (KI-020), for the plan's assumptions; nothing for a writer that never prepared.
  private async coverageNotes(content: PlanContent): Promise<string[]> {
    const prepared = this.prepared ? await this.prepared : null;

    if (!prepared?.repo) {
      return [];
    }

    const { deps } = this.context;
    const settings = await readRepoCommandSettings(deps.db, prepared.vault);
    const name = prepared.repo.catalogName ?? prepared.repo.name;
    const checkout = join(deps.repoCache.root, prepared.repo.name);

    return coverageNotes(content, name, repoSetupOf(settings, name), buildCommandsOf(settings, name), checkoutFacts(checkout));
  }

  private policy(call: ToolPolicyCall): ToolPolicyDecision | Promise<ToolPolicyDecision> {
    return workStopRefusal(call, this.tasks, PLANNING_STOP) ?? this.modeRefusal(call) ?? planningShellRefusal(call) ?? planningDocsOnly(call);
  }

  private runFolder(): PlanningFolder | null {
    const worktree = this.context.deps.runWorktree?.current;

    return worktree ? this.folderAt(worktree.path) : null;
  }
}

// With approval auto the implementation task needs no review behind it. What an earlier run of the task handed off counts
// as the run's own: a new implementation task may wait for the review that run stored.
function handoffOutcome(target: WriterTarget, config: RunConfig, earlier: EarlierPlanning | null): PlanningOutcome {
  const reviewRefs = [...(earlier?.reviewIds ?? []), ...target.tasks.flatMap((task, index) => (isApprovalReview(task) ? [`new:${index + 1}`, target.taskIds[index]] : []))];
  const isGated = (dependsOn: readonly string[]) => config.approval === "auto" || dependsOn.some((ref) => reviewRefs.includes(ref));
  const isImplementation = (task: CreatedTask) => task.assignee === IMPLEMENT_TASK_TYPE && isGated(task.dependsOn);

  return {
    hasAsked: target.handoffs.some((handoff) => handoff.intent === "ask"),
    hasReview: reviewRefs.length > 0,
    hasImplementation: target.tasks.some(isImplementation) || (earlier?.implementations ?? []).some((task) => isGated(task.dependsOn)),
  };
}
