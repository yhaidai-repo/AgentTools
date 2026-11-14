import { defineTool, type ToolDefinition } from "@agenttools/runtime";
import { z } from "zod";
import type { FixCommentResult } from "./models/FixCommentResult";
import type { FixDraft } from "./models/FixDraft";

// The fix agent's output tool: what became of each comment of the task. Every listed comment is answered once, with the reason (where it
// was fixed, or why it was not); nothing is written until the run succeeds, and the answers are the run's outputs.
export function createFixTools(draft: FixDraft, commentIds: () => string[]): ToolDefinition<any>[] {
  return [writeFixResultTool(draft, commentIds)];
}

function writeFixResultTool(draft: FixDraft, commentIds: () => string[]) {
  return defineTool({
    name: "write_fix_result",
    annotations: { readOnly: false },
    description: "Report what you did about each comment of this fix task, once the fixes are committed on the branch (locally; never push): every comment id the task lists exactly once, as fixed (say what you changed and where, with the commit) or not_fixed (say why: the person's answer, a conflict, something you can't do). Another call replaces the earlier one. Then write_result.",
    input: {
      summary: z.string().min(1).describe("What the branch changes now, in 2-5 sentences, for the person who reviews it and pushes it"),
      comments: z.array(z.object({
        comment_id: z.string().describe("The comment's id, as the task lists it, e.g. RC-6322-003"),
        status: z.enum(["fixed", "not_fixed"]),
        reason: z.string().min(1).describe("fixed: what changed and where (file, commit); not_fixed: why not"),
      })).min(1),
    },
    handler: async (input) => {
      const results: FixCommentResult[] = input.comments.map((entry) => ({ commentId: entry.comment_id, status: entry.status, reason: entry.reason }));
      const problems = resultProblems(results, commentIds());

      if (problems.length > 0) {
        return { text: `Not saved, fix and retry: ${problems.join("; ")}.`, isError: true };
      }

      draft.result = { summary: input.summary, comments: results };

      return { text: `Fix result saved: ${results.filter((entry) => entry.status === "fixed").length} fixed, ${results.filter((entry) => entry.status === "not_fixed").length} not fixed.` };
    },
    replayOnResume: true,
  });
}

// Each listed comment answered once, none that the task doesn't list.
function resultProblems(results: FixCommentResult[], listed: string[]): string[] {
  const answered = results.map((entry) => entry.commentId);
  const missing = listed.filter((id) => !answered.includes(id));
  const unknown = [...new Set(answered.filter((id) => !listed.includes(id)))];
  const twice = [...new Set(answered.filter((id, index) => answered.indexOf(id) !== index))];

  return [
    ...(missing.length > 0 ? [`no answer for ${missing.join(", ")}`] : []),
    ...(unknown.length > 0 ? [`${unknown.join(", ")} isn't a comment of this task`] : []),
    ...(twice.length > 0 ? [`${twice.join(", ")} answered twice`] : []),
  ];
}
