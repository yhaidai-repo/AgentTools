import { codeReview, type localItem, type PowerLoomDb } from "@powerloom/db";
import { eq } from "drizzle-orm";
import { movedLocalRepoHead } from "../review/localRepoHead";
import type { AgentDeps } from "../models/AgentDeps";
import { commitRunOutputs } from "../outputs/commitRunOutputs";
import type { RunOutput } from "../outputs/models/RunOutput";
import type { RunStep } from "@powerloom/core";
import type { BetterReviewRun } from "./models/BetterReviewRun";
import type { BetterReviewSummary } from "./models/BetterReviewSummary";
import type { ReviewerNote } from "./models/ReviewerNote";
import { renderSummary } from "./renderSummary";
import { saveRules } from "./saveCodeRules";
import { commentKeys, lastCommentIds, reviewerNotesWithCarried } from "./threadsSeen";
import { commentGate } from "../review/commentGate";

type ItemRow = typeof localItem.$inferSelect;

const DETAILS_VERSION = 1;

// A successful run: the agent's decisions on earlier comments apply (fixed, kept and moved, refined, withdrawn), earlier
// comments whose code changed and that it didn't decide on are outdated, its new comments are added, the research tasks
// it created are written, and the review records the reviewed commit (the next follow-up's anchor), the summary, the
// details (the threads' verdicts, carried ones included, and the newest comment it saw in each) and the comments it saw,
// so the PR sync doesn't queue a follow-up for them; the commit, summary and details are also this run's version.
// PowerLoom writes the comments and the record in one step, under the review's lock, and counts the comments still
// unresolved then: while any blocker or major one is, the record is the one with the approval gate; while any comment is,
// the review stays active.
// Published rules carry stable identities: a later failure can be retried without appending them again.
export async function commitBetterReview(deps: AgentDeps, task: ItemRow, run: BetterReviewRun, step: RunStep & { runId: number }, taskIds: string[], fetcher?: typeof fetch, result: BetterReviewSummary | null = run.draft.result): Promise<string[]> {
  await requireOpenReview(deps.db, run.context!.pr.id);

  if (!result) {
    throw new Error(`Review ${run.context!.pr.id} has no summary to publish.`);
  }

  const rules = await saveRules(deps, run, step.runId, task.id);
  const committed = await commitRunOutputs(deps.powerloomUrl, step.runId, { rootRunId: step.rootRunId, stepKey: step.stepKey }, reviewOutputs(run, rules, taskIds, result), fetcher);
  const ruleIds = rules.ids.filter((id): id is string => id !== null);

  return [...committed.lines, ...taskIds, ...ruleIds];
}

// Rules are appended to a vault note before PowerLoom writes the review's records, so a review that is gone or closed is refused first,
// or its rules would be appended for nothing. PowerLoom checks again under the review's lock.
async function requireOpenReview(db: PowerLoomDb, prId: number): Promise<void> {
  const [review] = await db.select({ status: codeReview.status }).from(codeReview).where(eq(codeReview.prId, prId));

  if (!review) {
    throw new Error(`Review ${prId} no longer exists; publication refused.`);
  }

  if (review.status === "closed") {
    throw new Error(`Review ${prId} is closed; publication refused.`);
  }
}

function reviewOutputs(run: BetterReviewRun, rules: Awaited<ReturnType<typeof saveRules>>, taskIds: string[], result: BetterReviewSummary): RunOutput[] {
  const checkout = run.checkout!;
  const { pr, moveTo } = movedLocalRepoHead(run.context!.pr, checkout.sourceCommit);
  const decided = new Set(run.draft.updates.map((update) => update.id));
  const comments = { prId: pr.id, commit: checkout.sourceCommit, localRepoCommit: moveTo, outdatedIds: run.outdatedIds.filter((id) => !decided.has(id)), updates: run.draft.updates.map(updateOf), comments: run.draft.comments.map(commentOf) };
  const threads = "threads" in run.context!.otherReviews ? run.context!.otherReviews.threads : null;
  const reviewedIteration = pr.sourceCommit === checkout.sourceCommit ? pr.iteration : null;
  const notes = reviewerNotesWithCarried(run.context!, run.draft.reviewerNotes);
  const record = (result: BetterReviewSummary) => ({ summaryMd: renderSummary(result, notes, run.checks), details: detailsOf(run, rules, taskIds, result, notes, threads) });

  return [
    { kind: "review-comments", payload: comments },
    { kind: "review-summary", payload: { prId: pr.id, reviewedCommit: checkout.sourceCommit, reviewedIteration, ready: record(result), gated: result.verdict === "ready" ? record(gatedResult(result)) : null, seenCommentKeys: threads ? commentKeys(threads) : null } },
  ];
}

// The approval the unresolved blocker and major comments block; PowerLoom puts their count where `{blocking}` stands.
function gatedResult(result: BetterReviewSummary): BetterReviewSummary {
  return { ...result, verdict: "not_ready", assessment: `${commentGate("{blocking}")} ${result.assessment}` };
}

function detailsOf(run: BetterReviewRun, rules: Awaited<ReturnType<typeof saveRules>>, taskIds: string[], result: BetterReviewSummary, notes: ReviewerNote[], threads: Parameters<typeof lastCommentIds>[0] | null) {
  return {
    version: DETAILS_VERSION,
    agent: "better-review",
    commit: run.checkout!.sourceCommit,
    mode: run.mode,
    result,
    reviewerNotes: notes,
    threadsSeen: threads ? lastCommentIds(threads) : run.context!.previous?.threadsSeen ?? {},
    rules: run.draft.rules.map((rule, index) => ({ ...rule, id: rules.ids[index] ?? null })),
    rulesPath: run.context!.rules.path,
    globalRulesPath: run.context!.rules.globalPath,
    rulesSaved: rules.saved,
    rulesProblem: rules.problem,
    researchTaskIds: taskIds,
    checks: run.checks,
  };
}

function updateOf(update: BetterReviewRun["draft"]["updates"][number]) {
  const anchor = update.anchor ? { commit: update.anchor.commit, startLine: update.anchor.startLine, endLine: update.anchor.endLine, snippet: update.anchor.snippet, snippetStartLine: update.anchor.snippetStartLine } : null;

  return { id: update.id, action: update.action, reply: update.reply, body: update.body, anchor };
}

function commentOf(comment: BetterReviewRun["draft"]["comments"][number]) {
  return { path: comment.path, startLine: comment.startLine, endLine: comment.endLine, severity: comment.severity, category: comment.category ?? null, body: comment.body, snippet: comment.snippet, snippetStartLine: comment.snippetStartLine };
}
