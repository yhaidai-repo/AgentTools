import { defineTool, type ToolDefinition } from "@agenttools/runtime";
import { workItemNumberOf } from "@powerloom/core";
import { z } from "zod";
import type { FixCommentResult } from "./models/FixCommentResult";
import type { FixDraft } from "./models/FixDraft";

// The fix agent's output tool: what became of each comment and linked work item of the task. Every listed id is answered once, with the reason (where it
// was fixed, or why it was not); nothing is written until the run succeeds, and the answers are the run's outputs. A saved result names the run's
// one hand-over commit (`askHandOverCommit` answers its message).
export function createFixTools(draft: FixDraft, entryIds: () => string[], askHandOverCommit: (summary: string) => string | null): ToolDefinition<any>[] {
  return [writeFixResultTool(draft, entryIds, askHandOverCommit)];
}

export const FIX_RESULT_TOOL = "write_fix_result";

function writeFixResultTool(draft: FixDraft, entryIds: () => string[], askHandOverCommit: (summary: string) => string | null) {
  return defineTool({
    name: FIX_RESULT_TOOL,
    annotations: { readOnly: false },
    description: "Report what you did about each comment and linked work item of this fix task, once the fixes are committed on the branch (locally; never push): every comment and work item id the task lists exactly once, as fixed (say what you changed and where) or not_fixed (say why: the person's answer, a conflict, something you can't do). When the run ends, PowerLoom folds the run's commits into one commit `#<id> <commit_summary>`. Another call replaces the earlier one. Then write_result.",
    input: {
      summary: z.string().min(1).describe("What the branch changes now, in 2-5 sentences, for the person who reviews it and pushes it"),
      commit_summary: z.string().min(1).max(100).optional().describe("The run's one commit's summary, one short line without the id (PowerLoom writes `#<id> <commit_summary>`); 'Fix review comments <ids> and work items <ids>' when left out"),
      comments: z.array(z.object({
        comment_id: z.string().describe("The comment's or work item's id, as the task lists it, e.g. RC-6322-003 or WI-26301"),
        status: z.enum(["fixed", "not_fixed"]),
        reason: z.string().min(1).describe("fixed: what changed and where (file); not_fixed: why not"),
      })).min(1),
    },
    handler: async (input) => {
      const results: FixCommentResult[] = input.comments.map((entry) => ({ commentId: entry.comment_id, status: entry.status, reason: entry.reason }));
      const problems = resultProblems(results, entryIds());

      if (problems.length > 0) {
        return { text: `Not saved, fix and retry: ${problems.join("; ")}.`, isError: true };
      }

      draft.result = { summary: input.summary, comments: results };

      const message = askHandOverCommit(input.commit_summary ?? defaultCommitSummary(results));
      const saved = `Fix result saved: ${results.filter((entry) => entry.status === "fixed").length} fixed, ${results.filter((entry) => entry.status === "not_fixed").length} not fixed.`;

      return { text: message ? `${saved}\nWhen the run ends, PowerLoom folds the run's commits into one commit: ${message}. Don't squash, amend or reset the branch yourself.` : saved };
    },
    replayOnResume: true,
  });
}

// The fixed comments and work items by kind, or all of them when none was fixed.
function defaultCommitSummary(results: FixCommentResult[]): string {
  const fixed = results.filter((entry) => entry.status === "fixed").map((entry) => entry.commentId);

  return fixed.length > 0 ? `Fix ${entriesText(fixed)}` : `${capitalized(entriesText(results.map((entry) => entry.commentId)))}: none fixed`;
}

function entriesText(ids: string[]): string {
  const comments = ids.filter((id) => workItemNumberOf(id) === null);
  const workItems = ids.filter((id) => workItemNumberOf(id) !== null);

  return [...(comments.length > 0 ? [`review comments ${comments.join(", ")}`] : []), ...(workItems.length > 0 ? [`work items ${workItems.join(", ")}`] : [])].join(" and ");
}

function capitalized(text: string): string {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

// Each listed id answered once, none that the task doesn't list.
function resultProblems(results: FixCommentResult[], listed: string[]): string[] {
  const answered = results.map((entry) => entry.commentId);
  const missing = listed.filter((id) => !answered.includes(id));
  const unknown = [...new Set(answered.filter((id) => !listed.includes(id)))];
  const twice = [...new Set(answered.filter((id, index) => answered.indexOf(id) !== index))];

  return [
    ...(missing.length > 0 ? [`no answer for ${missing.join(", ")}`] : []),
    ...(unknown.length > 0 ? [`${unknown.join(", ")} isn't a comment or work item of this task`] : []),
    ...(twice.length > 0 ? [`${twice.join(", ")} answered twice`] : []),
  ];
}
