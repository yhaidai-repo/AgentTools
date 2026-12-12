import type { localItem } from "@powerloom/db";
import type { ToolDefinition } from "@agenttools/runtime";
import { checkoutPullRequest, removeCheckout, reviewRepo } from "../review/reviewCheckout";
import { loadPullRequest } from "../review/loadReviewContext";
import { findOutdatedComments } from "../review/outdatedComments";
import { parseUnifiedDiff } from "../review/prDiff";
import { reviewCheckoutsRoot } from "../review/reviewCheckouts";
import { pinRunnerBranch } from "../review/pinRunnerBranch";
import type { ReadLog } from "../evidence/ReadLog";
import type { OpenReposOptions } from "../models/OpenReposOptions";
import type { RepoSource } from "../models/RepoSource";
import type { TaskContext } from "../models/TaskContext";
import { numberOption, outsideAccessContext } from "../stage";
import type { RunWriter } from "../toolset/models/RunWriter";
import type { WriterRunContext } from "../toolset/models/WriterRunContext";
import type { WriterSettlement } from "../toolset/models/WriterSettlement";
import type { WriterTarget } from "../toolset/models/WriterTarget";
import { reviewChecksFor } from "../reviewChecks/reviewChecksPhase";
import { buildBetterReviewMessage } from "./betterReviewMessage";
import { missingOutputProblem } from "../toolset/missingOutputProblem";
import { createBetterReviewTools, SUMMARY_TOOL } from "./betterReviewTools";
import { commitBetterReview } from "./commitBetterReview";
import { partialSummaryOf } from "./partialSummary";
import { loadBetterReviewContext } from "./loadBetterReviewContext";
import { readLocalBranchesGranted } from "./readLocalBranchesGrant";
import { pcBranchReaderOf, pcCheckoutRefusal } from "../pcCheckouts/pcBranchReader";
import { readPcCheckoutsGranted } from "../pcCheckouts/readPcCheckoutsGrant";
import { isRunnerReview, namesPullRequest, reviewTaskDataOf } from "./reviewTaskData";
import { startBranchReview } from "./startBranchReview";
import type { BetterReviewRun } from "./models/BetterReviewRun";
import { chooseScope } from "./reviewScope";

type ItemRow = typeof localItem.$inferSelect;

export const BETTER_REVIEW_INTEGRATION = "reviewPullRequests";
const DEFAULT_MAX_DIFF_LINES = 3000;
const NO_PULL_REQUEST = "The review can't start: this task names no pull request; tick 'Read unpushed branches' in its Config to review the PBI's work branch, or queue the review from a pull request, then Continue.";

const NOT_PUSHED_NOT_GRANTED = "The review can't start: it reviews a branch only PowerLoom has, not pushed; tick 'Read unpushed branches' in its Config, then Continue.";

// Better Review's tools as a granted writer (stage 2b, 2026-10-23): the PR's PBIs in full, the repo's review rules, the
// other reviewers' threads, research tasks, and a follow-up anchored to the last reviewed commit; the PR is checked out
// as a worktree the repo tools read. The comments, the review's version and the rules are written once the run succeeds.
export class BetterReviewWriter implements RunWriter {
  readonly integration = BETTER_REVIEW_INTEGRATION;
  readonly keepsStagedOnCheckpoint = true as const;
  commitDraft(): unknown { return { draft: this.run.draft, commit: this.run.checkout?.sourceCommit }; }

  private readonly run: BetterReviewRun = {
    context: null,
    checkout: null,
    scope: { reviewed: [], skipped: [] },
    mode: { kind: "full", reason: "not prepared" },
    fullPatches: new Map(),
    checks: null,
    codeChanged: true,
    triggerThreads: null,
    outdatedIds: [],
    repos: { isOn: false, repos: [], commits: {}, tools: [] },
    toolset: null,
    draft: { summary: null, comments: [], updates: [], result: null, reviewerNotes: [], rules: [] },
  };

  constructor(private readonly context: TaskContext, private readonly fetcher?: typeof fetch) {}

  // A review is of a pull request the task names (data.prId, set when a PR is queued). A task with none, a flow's review of a PBI, reviews the
  // PBI's work branch in the runner's clone when the agent may read unpushed branches: the task then names the branch review it made.
  async inputProblem(task: ItemRow): Promise<string | null> {
    const pcRefusal = pcCheckoutRefusal(this.context, task, "review");

    if (pcRefusal !== null) {
      return pcRefusal;
    }

    if (namesPullRequest(task)) {
      return this.runnerReviewProblem(task);
    }

    return this.readsLocalChanges() ? startBranchReview(this.context, task, this.fetcher) : NO_PULL_REQUEST;
  }

  // Either grant lets a review read a branch PowerLoom has not pushed: its own clone's (Read unpushed branches), or a PC checkout's (Read PC checkouts).
  private readsLocalChanges(): boolean {
    return readLocalBranchesGranted(this.context.agent) || readPcCheckoutsGranted(this.context.agent);
  }

  // A task that names a runner review (made by an earlier run) reads a branch only PowerLoom has: that stays behind the grant.
  private async runnerReviewProblem(task: ItemRow): Promise<string | null> {
    if (this.readsLocalChanges()) {
      return null;
    }

    return (await isRunnerReview(this.context.deps.db, task)) ? NOT_PUSHED_NOT_GRANTED : null;
  }

  async repoSources(task: ItemRow): Promise<RepoSource[]> {
    const reviewed = await loadPullRequest(this.context.deps.db, (await reviewTaskDataOf(this.context.deps.db, task)).prId);

    return [{ vault: reviewed.vault, names: [reviewed.repoName] }];
  }

  repoOptions(_task: ItemRow, runId: number): OpenReposOptions {
    return { toolsRoot: reviewCheckoutsRoot(this.context.deps, runId) };
  }

  tools(log: ReadLog): ToolDefinition<any>[] {
    return createBetterReviewTools(this.run, log);
  }

  // Each step is a traced phase: the PR and what the review reads first, the PR checkout, the scope.
  async contextBlocks(task: ItemRow, run: WriterRunContext): Promise<string[]> {
    const { deps, agent } = this.context;
    const data = await reviewTaskDataOf(deps.db, task);
    const reviewed = await loadPullRequest(deps.db, data.prId);

    this.run.triggerThreads = data.trigger === "reviewer-comments" ? data.threads ?? [] : null;
    this.run.repos = run.repos;
    this.run.context = await loadBetterReviewContext(this.context, reviewed, reviewRepo(run.repos, reviewed.repoName), outsideAccessContext(agent.id, run.runId, task));

    const { pr, repo } = this.run.context;

    await run.session.phase("review-context", {
      pbis: this.run.context.pbiTexts.map((pbi) => pbi.adoId),
      rules: this.run.context.rules.rules.filter((rule) => rule.active).map((rule) => rule.id),
      threads: "threads" in this.run.context.otherReviews ? this.run.context.otherReviews.threads.length : this.run.context.otherReviews.unavailable,
      research: this.run.context.research.map((item) => item.taskId),
    });

    const pinned = await pinRunnerBranch(deps.repoCache, repo, pr, pcBranchReaderOf(this.context, task, repo, `run:${run.runId}`));

    this.run.checkout = await checkoutPullRequest(this.context, run.runId, repo, pinned.pr);
    await run.session.phase("checkout", { commit: this.run.checkout.sourceCommit, mergeBase: this.run.checkout.mergeBase, note: pinned.note ?? undefined });

    const prFiles = parseUnifiedDiff(await deps.repoCache.diff(repo, this.run.checkout.mergeBase, this.run.checkout.sourceCommit));
    const choice = await chooseScope(deps.repoCache, repo, this.run.checkout, prFiles, this.run.context.previous?.commit ?? null, numberOption(agent, "maxDiffLines", DEFAULT_MAX_DIFF_LINES), data.full === true);

    this.run.mode = choice.mode;
    this.run.scope = choice.scope;
    this.run.fullPatches = choice.fullPatches;
    this.run.codeChanged = choice.codeChanged;
    this.run.outdatedIds = await findOutdatedComments(deps.repoCache, repo, this.run.context.earlierComments, this.run.checkout.sourceCommit);
    await run.session.phase("diff", { mode: this.run.mode, files: prFiles.length, reviewed: this.run.scope.reviewed.length, skipped: this.run.scope.skipped.length, changedComments: this.run.outdatedIds });

    this.run.checks = await reviewChecksFor(this.context, { runId: run.runId, vault: reviewed.vault, repoName: reviewed.repoName, repo: reviewRepo(run.repos, reviewed.repoName), checkout: this.run.checkout, prFiles, codeChanged: this.run.codeChanged });
    await run.session.phase("checks", { ran: this.run.checks !== null, checks: this.run.checks?.checks.map((check) => ({ name: check.name, skipped: check.skipped, added: check.added })) ?? [] });

    const message = buildBetterReviewMessage(this.run.context, this.run.checkout, this.run.scope, this.run.mode, this.run.outdatedIds, this.run.triggerThreads, this.run.checks);

    return pinned.note ? [pinned.note, message] : [message];
  }

  // The commit lists the comments and rules as the run's outputs itself, so nothing is returned to list twice.
  // A run that ended before its summary tool saved one keeps its comments, with the run's own last result as a partial summary.
  async commit(target: WriterTarget): Promise<string[]> {
    const summary = this.run.draft.result ?? partialSummaryOf(target.result);

    if (!this.run.context || !this.run.checkout || !summary) {
      return [];
    }

    await commitBetterReview(target.deps, target.task, this.run, { runId: target.runId, rootRunId: target.rootRunId, stepKey: "review" }, target.taskIds, undefined, summary);

    return [];
  }

  completionProblem(): string | null {
    return missingOutputProblem(this.settlement(), SUMMARY_TOOL);
  }

  // The review's result is the task's output.
  settlement(): WriterSettlement | null {
    return this.run.draft.result ? null : { kind: "missing", output: "the review's result (its summary tool)" };
  }

  async cleanUp(): Promise<void> {
    await removeCheckout(this.context, this.run);
  }
}
