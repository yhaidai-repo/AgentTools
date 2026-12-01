import type { AgentDefinition } from "@agenttools/config";
import { defineTool, type ToolCallContext, type ToolDefinition, type ToolResult } from "@agenttools/runtime";
import { answerReviewCommentAction, COORDINATION_LIMITS, getReviewAction, runAction, type ReviewFixTask } from "@powerloom/core";
import { z } from "zod";
import { actionToolOf } from "../../actionTool";
import { keepDecision } from "../coordinationRecordTools";
import type { CoordinatorReviewSources } from "./models/CoordinatorReviewSources";
import { isReviewInScope, prOfComment, reviewsOfExecution } from "./reviewScope";

export const COORDINATOR_REVIEWS_INTEGRATION = "coordinatorReviews";
export const REVIEW_READ_TOOL = "review_read";
export const REVIEW_ANSWER_COMMENT_TOOL = "review_answerComment";
export const REVIEW_FIX_TOOL = "review_fix";

const NOT_IN_A_FLOW = "These tools work only in the run of a flow's Coordinator, for the reviews of its execution's PBI or work branch: this run is not one.";
const WHAT_MAX = COORDINATION_LIMITS.what;
const WHY_MAX = COORDINATION_LIMITS.why;

// The Coordinator's own grant, apart from its tools and its skill: reading the reviews of its execution, answering their comments in
// PowerLoom and starting the review's fix task as its worker (user decision 2026-11-30). Only an agent whose Config switches it on gets them.
export function hasCoordinatorReviews(agent: AgentDefinition): boolean {
  return agent.capabilities.integrations?.[COORDINATOR_REVIEWS_INTEGRATION] === true;
}

export function createCoordinatorReviewTools(agent: AgentDefinition, sources: () => CoordinatorReviewSources): ToolDefinition<any>[] {
  if (!hasCoordinatorReviews(agent)) {
    return [];
  }

  const reviews = sources();

  return [reviewReadTool(reviews), reviewAnswerCommentTool(reviews), reviewFixTool(reviews)];
}

function reviewReadTool(sources: CoordinatorReviewSources) {
  return defineTool({
    name: REVIEW_READ_TOOL,
    annotations: { readOnly: true, destructive: false },
    description: "Read the code reviews of your flow execution's PBI or work branch: without a pull request id, each review with the number of its open comments by severity; with one, that review as review_get reads it: the pull request, the agents' summary, every comment with its severity, file, line, status and the answer to it, the open work items its comments link, and the review tasks. Only reviews of your execution's PBI or work branch; any other is refused. It changes nothing.",
    input: { prId: z.number().int().positive().optional().describe("The pull request's id; leave out to list the reviews of your execution's PBI or work branch") },
    handler: async (input) => (input.prId === undefined ? listed(sources) : readOne(sources, input.prId)),
  });
}

// The action's own tool, review_answerComment (one job, one tool: a run tool beside an action is refused), narrowed to the execution's reviews and
// kept in the decision log: its handler runs the action's own, so the answer is stored as any answer is.
function reviewAnswerCommentTool(sources: CoordinatorReviewSources): ToolDefinition<any> {
  const own = actionToolOf(answerReviewCommentAction, sources.actionContext);

  return {
    ...own,
    description: "Answer one code-review comment of your flow execution's PBI or work branch, in the person's place: the answer is stored in PowerLoom and read by the review agent's next run and by the fix task; it is never posted to Azure DevOps. An empty answer takes a given answer back. Only a comment of a review of your execution's PBI or work branch; any other is refused. Each call is kept in your decision log as an assumption, with why.",
    input: { ...own.input, why: z.string().trim().min(1).max(WHY_MAX).describe("Why you answered so, from the review, the task and the evidence") },
    handler: async (input, call) => answerComment(sources, own, input as { commentId: string; answer: string; why: string }, call),
  };
}

function reviewFixTool(sources: CoordinatorReviewSources) {
  return defineTool({
    name: REVIEW_FIX_TOOL,
    annotations: { readOnly: false, destructive: false },
    description: "Start the fix task for the open comments of a review of your flow execution's PBI or work branch: one task for all its open comments (and the open work items they link), as the review page's Fix all does, on the pull request's source branch; it commits locally and never pushes. It is your worker task: your task waits for it and runs again once it is closed, and its result comes to you as a worker result. Answer the comments first (review_answerComment): the answers decide what the task does. In an Ask flow your first call asks the user to approve the agent and starts nothing; stop that piece of work. Only a review of your execution's PBI or work branch; any other is refused. Each call is kept in your decision log, with why.",
    input: {
      prId: z.number().int().positive().describe("The pull request's id as review_read shows it"),
      why: z.string().trim().min(1).max(WHY_MAX).describe("Why the comments need a fix task now, from the review and the task's done criteria"),
    },
    handler: async (input) => startFix(sources, input),
  });
}

async function listed(sources: CoordinatorReviewSources): Promise<ToolResult> {
  const scope = scopeProblem(sources);

  if (scope !== null) {
    return refused(scope);
  }

  const reviews = await reviewsOfExecution(sources.db, sources.task);

  return { text: reviews.length === 0 ? "No review belongs to your execution's PBI or work branch." : JSON.stringify(reviews, null, 2) };
}

async function readOne(sources: CoordinatorReviewSources, prId: number): Promise<ToolResult> {
  const refusal = await refusalFor(sources, prId);

  if (refusal !== null) {
    return refused(refusal);
  }

  const read = await runAction(getReviewAction, sources.actionContext, { prId, vault: sources.task.vault });

  return read.ok ? { text: JSON.stringify(read.value, null, 2) } : refused(read.error);
}

async function answerComment(sources: CoordinatorReviewSources, own: ToolDefinition<any>, input: { commentId: string; answer: string; why: string }, call: ToolCallContext | undefined): Promise<ToolResult> {
  const prId = await prOfComment(sources.db, input.commentId);
  const refusal = prId === null ? `${input.commentId} is no comment of any review.` : await refusalFor(sources, prId);

  if (refusal !== null) {
    return refused(refusal);
  }

  const answered = await own.handler({ commentId: input.commentId, answer: input.answer }, call);

  if (answered.isError) {
    return refused(answered.text);
  }

  return kept(sources, `${input.answer === "" ? "Took back the answer to" : "Answered"} review comment ${input.commentId} of PR ${prId} in a person's place`, input.why, "Answered; stored in PowerLoom only, never posted to Azure DevOps.");
}

async function startFix(sources: CoordinatorReviewSources, input: { prId: number; why: string }): Promise<ToolResult> {
  const refusal = await refusalFor(sources, input.prId) ?? await approvalRefusalFor(sources, input.prId);

  if (refusal !== null) {
    return refused(refusal);
  }

  const made = await sources.actionContext.powerloom.createReviewFixTask(sources.task.vault, input.prId, sources.records.runId);

  if (!made.ok) {
    return refused(made.error);
  }

  return kept(sources, fixDecisionOf(input.prId, made.value), input.why, `${made.value.message} It is your worker task: your task waits for it; end this run with write_result (status partial) and read its result on the next run.`);
}

function fixDecisionOf(prId: number, task: ReviewFixTask): string {
  return `Started fix task ${task.taskId} for ${task.comments.length} comment(s) of PR ${prId}`;
}

// The call asks the user's approval first in an Ask flow, as the first call to any worker does; nothing is started until they approve.
async function approvalRefusalFor(sources: CoordinatorReviewSources, prId: number): Promise<string | null> {
  const workerId = await sources.fixAgentId();

  if (workerId === null) {
    return "No agent node of this flow takes fix tasks, so there is no worker to start one for: add a fix node the Coordinator calls.";
  }

  return sources.flowWorkers!.callRefusalOf(workerId, `A fix task for the open comments of PR ${prId}.`);
}

// Why this run may not work on the review, or null: it is the Coordinator of an execution, and the review is of its PBI or work branch.
async function refusalFor(sources: CoordinatorReviewSources, prId: number): Promise<string | null> {
  const scope = scopeProblem(sources);

  if (scope !== null) {
    return scope;
  }

  return await isReviewInScope(sources.db, sources.task, prId) ? null : `Pull request ${prId} is no review of this flow execution's PBI or work branch: you work only on those.`;
}

function scopeProblem(sources: CoordinatorReviewSources): string | null {
  if (!sources.flowWorkers?.isCoordinator) {
    return NOT_IN_A_FLOW;
  }

  return sources.task.pbiId === null ? "This flow execution has no PBI, so no review belongs to it." : null;
}

async function kept(sources: CoordinatorReviewSources, what: string, why: string, done: string): Promise<ToolResult> {
  const record = await keepDecision(sources.records, { what: what.slice(0, WHAT_MAX), why, assumption: true });

  return record.isError ? { text: `${done} (${record.text})` } : { text: done };
}

function refused(text: string): ToolResult {
  return { text: `Not done: ${text}`, isError: true };
}
